// Sends every fidelity case through Snowplow Micro once and records its verdict, so the unit tests can compare
// against Snowplow without Docker. Needs Docker and access to Docker Hub.
//
// A case without `rawEntity` is sent as a self-describing event whose data is `data`. A case with `rawEntity` is
// sent as a structured event carrying it as an entity: when `rawEntity` is itself a contexts envelope it is sent
// as is, so malformed envelopes can be tested; otherwise it is wrapped in a valid one.
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

const MICRO_IMAGE = 'snowplow/snowplow-micro:4.4.0'
const MICRO_PORT = Number(process.env.MICRO_PORT ?? 9090)
const MICRO = `http://127.0.0.1:${MICRO_PORT}`
const CONTEXTS = 'iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0'
const UNSTRUCT = 'iglu:com.snowplowanalytics.snowplow/unstruct_event/jsonschema/1-0-0'
const PAYLOAD = 'iglu:com.snowplowanalytics.snowplow/payload_data/jsonschema/1-0-4'
// Docker Desktop forwards host.docker.internal to the host's loopback; on Linux the container reaches the host
// through the bridge, so the registry must listen there.
const REGISTRY_BIND = process.platform === 'linux' ? '0.0.0.0' : '127.0.0.1'

const casesUrl = new URL('../packages/plugin/fidelity/cases.json', import.meta.url)
const resultsUrl = new URL('../packages/plugin/fidelity/micro-results.json', import.meta.url)
const containerName = `rozenite-snowplow-fidelity-${process.pid}`

const sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

const poll = async (deadline, check) => {
  if (await check()) {
    return true
  }
  if (Date.now() > deadline) {
    return false
  }
  await sleep(1000)
  return poll(deadline, check)
}

const schemaPath = (schema) => {
  const { format, name, vendor, version } = schema.self
  return `/schemas/${vendor}/${name}/${format}/${version}`
}

const startRegistry = (cases) => {
  const files = new Map(
    cases.flatMap((testCase) =>
      [testCase.schema, testCase.supersededBy]
        .filter(Boolean)
        .map((schema) => [schemaPath(schema), JSON.stringify(schema)])
    )
  )
  const server = createServer((request, response) => {
    const body = files.get(request.url ?? '')
    console.log(`registry ${request.method} ${request.url} ${body ? 200 : 404}`)
    if (!body) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(body)
  })
  return new Promise((resolve) => {
    server.listen(0, REGISTRY_BIND, () => resolve(server))
  })
}

const removeContainer = () => run('docker', ['rm', '-f', containerName]).catch(() => null)

const startMicro = async (registryPort) => {
  await run('docker', [
    'run',
    '--detach',
    '--name',
    containerName,
    '--add-host=host.docker.internal:host-gateway',
    '--publish',
    `127.0.0.1:${MICRO_PORT}:9090`,
    '--env',
    `MICRO_IGLU_REGISTRY_URL=http://host.docker.internal:${registryPort}`,
    MICRO_IMAGE,
  ])
  const ready = await poll(Date.now() + 120_000, () =>
    fetch(`${MICRO}/micro/all`).then(
      (response) => response.ok,
      () => false
    )
  )
  if (!ready) {
    throw new Error('Micro did not start within two minutes')
  }
}

const toPayload = (testCase) => {
  const common = {
    aid: testCase.id,
    dtm: String(Date.now()),
    eid: randomUUID(),
    p: 'mob',
    tv: 'rozenite-fidelity-0',
  }
  if (testCase.rawEntity === undefined) {
    return {
      ...common,
      e: 'ue',
      ue_pr: JSON.stringify({ data: { data: testCase.data, schema: selfUri(testCase.schema) }, schema: UNSTRUCT }),
    }
  }
  return { ...common, co: JSON.stringify(contextsOf(testCase.rawEntity)), e: 'se', se_ac: 'case', se_ca: 'fidelity' }
}

const isContexts = (raw) => Boolean(raw) && typeof raw === 'object' && raw.schema === CONTEXTS

const contextsOf = (raw) => (isContexts(raw) ? raw : { data: [raw], schema: CONTEXTS })

const selfUri = (schema) => {
  const { format, name, vendor, version } = schema.self
  return `iglu:${vendor}/${name}/${format}/${version}`
}

const send = async (testCase) => {
  const response = await fetch(`${MICRO}/com.snowplowanalytics.snowplow/tp2`, {
    body: JSON.stringify({ data: [toPayload(testCase)], schema: PAYLOAD }),
    headers: { 'content-type': 'application/json; charset=utf-8' },
    method: 'POST',
  })
  if (!response.ok) {
    throw new Error(`collector answered ${response.status} for ${testCase.id}`)
  }
}

const getJson = async (path) => {
  const response = await fetch(`${MICRO}${path}`)
  if (!response.ok) {
    throw new Error(`${path} answered ${response.status}`)
  }
  return response.json()
}

const parseJson = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Lookup histories carry registry URLs and timestamps, so only the stable error names are kept.
const lookupSuffix = ({ lookupHistory = [] }) => {
  const lookups = [...new Set(lookupHistory.flatMap(({ errors }) => errors.map((e) => e.error)))]
  return lookups.length > 0 ? ` (${lookups.toSorted().join(', ')})` : ''
}

const schemaReports = (schemaKey, error) => {
  const { dataReports = [], schemaIssues = [] } = error
  const reports = [...dataReports, ...schemaIssues].map(({ message }) => `${schemaKey}: ${message}`)
  if (reports.length > 0) {
    return reports
  }
  return [`${schemaKey}: ${error.error ?? 'unknown error'}${lookupSuffix(error)}`]
}

const reportsOf = (message) => {
  const { error = {}, schemaKey } = message
  // Other bad row types, such as tracker protocol violations, have no schema key; their messages are kept whole.
  if (schemaKey === undefined) {
    return [JSON.stringify(message)]
  }
  return schemaReports(schemaKey, error)
}

const rowOf = (error) => (typeof error === 'string' ? parseJson(error) : error)

const messagesIn = (row) => row?.data?.failure?.messages

const failureMessagesOf = (error) => {
  const messages = messagesIn(rowOf(error))
  return Array.isArray(messages) ? messages.flatMap(reportsOf) : []
}

// Bad rows also carry timestamps, event ids and the registry port; keeping only the failure messages makes
// re-recording produce the same file.
const messagesOf = (bad) => (bad.errors ?? []).flatMap(failureMessagesOf)

const previousBadMessages = (previous) => (previous?.verdict === 'bad' ? previous.messages : [])

const readVerdicts = async () => {
  const [good, bad] = await Promise.all([getJson('/micro/good'), getJson('/micro/bad')])
  const results = new Map()
  good.forEach((event) => {
    results.set(event.event?.app_id, { messages: [], verdict: 'good' })
  })
  // A bad verdict wins over a good one, so a case can never pass because one of its copies did.
  bad.forEach((event) => {
    const id = event.rawEvent?.parameters?.aid
    results.set(id, { messages: [...previousBadMessages(results.get(id)), ...messagesOf(event)], verdict: 'bad' })
  })
  return results
}

// Micro processes events asynchronously, so verdicts are read until every case has one or the time runs out.
const collect = async (ids, deadline) => {
  const results = await readVerdicts()
  const missing = ids.filter((id) => !results.has(id))
  if (missing.length === 0 || Date.now() > deadline) {
    return { missing, results }
  }
  await sleep(1000)
  return collect(ids, deadline)
}

const main = async () => {
  const cases = JSON.parse(await readFile(casesUrl, 'utf8'))
  const registry = await startRegistry(cases)
  const registryPort = registry.address().port
  console.log(`registry on ${REGISTRY_BIND}:${registryPort}`)
  process.on('SIGINT', () => {
    removeContainer().finally(() => process.exit(130))
  })
  try {
    await removeContainer()
    await startMicro(registryPort)
    await fetch(`${MICRO}/micro/reset`)
    await cases.reduce((previous, testCase) => previous.then(() => send(testCase)), Promise.resolve())
    const ids = cases.map((testCase) => testCase.id)
    const { missing, results } = await collect(ids, Date.now() + 60_000)
    const sorted = Object.fromEntries(
      ids.toSorted((a, b) => a.localeCompare(b)).flatMap((id) => (results.has(id) ? [[id, results.get(id)]] : []))
    )
    await writeFile(resultsUrl, `${JSON.stringify(sorted, null, '\t')}\n`)
    // The repo's formatter wraps lines by width, which JSON.stringify cannot match.
    await run('pnpm', ['exec', 'oxfmt', fileURLToPath(resultsUrl)])
    Object.entries(sorted).forEach(([id, { verdict }]) => console.log(`${verdict.padEnd(4)} ${id}`))
    if (missing.length > 0) {
      console.error(`no verdict for: ${missing.join(', ')}`)
      return 1
    }
    return 0
  } finally {
    if (process.env.KEEP_MICRO) {
      console.log(`keeping ${containerName}`)
    } else {
      await removeContainer()
    }
    registry.close()
  }
}

process.exit(
  await main().catch((error) => {
    console.error(error)
    return 1
  })
)
