# Fidelity cases

These cases compare the plugin's schema validation with Snowplow's. `micro-results.json` records what Snowplow Micro answered for each case, so the unit tests can check the plugin against Snowplow without Docker.

## Case shape

`cases.json` is an array of:

```ts
{
	id: string
	schema: object // full schema with its self block: iglu:com.acme.fidelity/<id>/jsonschema/1-0-0
	supersededBy?: object // the version named by schema.$supersededBy, served by the same registry
	data: unknown
	rawEntity?: unknown
	expected: 'valid' | 'invalid' | 'unverifiable' | 'not-found'
}
```

`expected` is the plugin state the case must give, written by hand from the design spec. It is not copied from Micro. Micro's verdict only has to be compatible with it:

| Micro  | Allowed `expected`                     |
| ------ | -------------------------------------- |
| `good` | `valid`, `unverifiable`                |
| `bad`  | `invalid`, `unverifiable`, `not-found` |

## How a case is sent

- Without `rawEntity`, the case is a self-describing event whose data is `data`, under the case's schema.
- With `rawEntity`, the case is a structured event carrying `rawEntity` as an entity. If `rawEntity` is itself a contexts envelope (its `schema` is `iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0`), it is sent as is, so malformed envelopes can be tested. Otherwise it is wrapped in a valid contexts envelope as its only item.

The case id is sent as the app id (`aid`), which is how verdicts are matched back to cases.

## Re-recording

Re-record after you change the Micro image in `packages/snowplow-micro-testing/src/micro.ts`: the recorded verdicts belong to that version. Needs Docker and access to Docker Hub. From the repository root:

```sh
pnpm --filter rozenite-snowplow-plugin fidelity:record
```

The script serves every schema from a local static Iglu registry, starts `snowplow/snowplow-micro:4.4.0` pointed at it, sends each case, reads `/micro/good` and `/micro/bad`, writes `micro-results.json` sorted by id and removes the container. It exits with an error if any case has no verdict. Messages keep only Snowplow's failure messages, so re-recording without changes produces the same file. Set `KEEP_MICRO=1` to keep the container for inspection, and `MICRO_PORT` to use a port other than 9090.

## Cases Micro cannot answer

A schema whose `$supersededBy` is not greater than its own version has no case here. Micro 4.4.0 counts the registry as failed ("Superseding version 1-0-0 isn't greater than the version of schema …"), as the spec does, but because no registry then supplies the schema it raises an Iglu system error and the event becomes neither good nor bad. There is no verdict to record, so the plugin's `unverifiable` for it is tested without Micro.

## Licence

Snowplow Micro is distributed under the Snowplow Limited Use License Agreement 1.1, which applies to anyone running the recording. This project's MIT licence does not cover Micro.
