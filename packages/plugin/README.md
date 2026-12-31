# rozenite-snowplow-plugin

A [Rozenite](https://www.rozenite.dev/) DevTools plugin for [Snowplow](https://snowplow.io) in React Native apps.

It shows the events your app tracks in React Native DevTools, with their payloads, entities and delivery state. It also checks each event against its Iglu schema. When a custom event has a wrong field, you see which field, in which event or entity, and why, before the pipeline rejects it.

Why: the collector answers 200 and the event still ends up in bad events. You find out late, far from the code that caused it.

- **Delivery state** for every event: Queued, Delivered, Waiting for retry or Failed.
- **Schema state** for every event: Valid schema, Invalid, Schema not found, Unverifiable, Not checked, or No schema.
- **Field errors** with the path, the received value and the broken rule.
- **Filters** by text, tracker and "problems only", and a JSON export of the filtered events.
- **Several trackers** at once, told apart by namespace.
- **Agent tools**: coding agents read the same events and errors.
- **Nothing in production**: a production build contains neither the panel nor the capture code.

Validation is optional. Without schemas, the plugin is still a complete event inspector. See [Validation is optional](#validation-is-optional).

## Installation

```sh
pnpm add rozenite-snowplow-plugin
```

Requirements:

| Package                          | Version       |
| -------------------------------- | ------------- |
| `react-native`                   | 0.76 or later |
| `@snowplow/react-native-tracker` | `>=4.2.0 <5`  |
| `react`                          | any           |
| Rozenite                         | 2.x           |

Set up Rozenite in your app first, as its documentation describes. The plugin does not support version 2 of the tracker, which relies on the native trackers that JavaScript hooks cannot see.

### `TextDecoder`

The plugin needs a global `TextDecoder` that supports the `fatal` and `ignoreBOM` options, because Effect's Schema creates one when it loads.

- **React Native 0.88 or later:** Hermes has it. Do nothing.
- **React Native 0.87 or older:** Hermes has no `TextDecoder`. Install a polyfill and import it before the plugin. For example, with `@exodus/bytes`, in `polyfill-text-decoder.js`:

  ```js
  import { TextDecoder } from '@exodus/bytes/encoding-lite.js'

  if (typeof globalThis.TextDecoder === 'undefined') {
    globalThis.TextDecoder = TextDecoder
  }
  ```

  Then import that module first in `index.js`:

  ```js
  import './polyfill-text-decoder'
  import { AppRegistry } from 'react-native'
  ```

Without a `TextDecoder`, the plugin turns itself off and logs a warning that names the polyfill. Your app keeps working. Metro may warn that `@exodus/bytes` imports `utf16.native.js`, which its `exports` map does not list. The bundle still works.

## Usage

Two changes: wrap the tracker config, and call a hook in a component.

```ts
import { newTracker } from '@snowplow/react-native-tracker'
import { withSnowplowDevTools } from 'rozenite-snowplow-plugin'

const tracker = await newTracker(
  withSnowplowDevTools(
    { namespace: 'app', endpoint: 'https://collector.example.com' },
    { registries: [{ name: 'Acme', url: 'https://iglu.example.com/api' }] }
  )
)
```

```tsx
import { useSnowplowDevTools } from 'rozenite-snowplow-plugin'

export const App = () => {
  useSnowplowDevTools()

  return <Navigation />
}
```

The wrapper captures events from the first one. The hook connects the panel and registers the agent tools. They are separate because `newTracker()` usually runs before React mounts. Metro's `inlineRequires`, on by default, runs a module only when its exports are first used, so import the module that calls `newTracker()` from your entry file for its side effect. Otherwise the panel lists the tracker only after its first event. Without the hook, capture and validation still work, but nothing shows them.

The second argument of `withSnowplowDevTools` is optional:

| Option       | Default | Meaning                                                                                                     |
| ------------ | ------- | ----------------------------------------------------------------------------------------------------------- |
| `registries` | none    | Iglu registries, each with a `name` and a `url`. There is no key field, so nobody puts a key in the bundle. |
| `maxEvents`  | `500`   | Events kept per tracker. The oldest go first.                                                               |
| `validation` | `true`  | `false` turns schema checks off for this tracker.                                                           |

What the wrapper does:

- It keeps your `plugins`, `onRequestSuccess` and `onRequestFailure`, and calls them as before.
- It adds its own plugin first, so it also sees events that another plugin tracks while activating.
- Wrapping a config that is already wrapped changes nothing.
- It handles several trackers, told apart by `namespace`. Creating a tracker again with the same namespace reuses its buffer.
- A plugin error never reaches your app and never blocks an event.

In a production build (`process.env.NODE_ENV === 'production'`), `withSnowplowDevTools` returns the config it received, the same object, and `useSnowplowDevTools` does nothing. The development code is loaded through a `require` guarded by that check, so it stays out of the release bundle.

## Validation is optional

Checking custom events needs their schemas, from an Iglu registry or from a local folder. Without them you still get the inspector, and custom events show "Not checked", which is neither a problem nor a success.

| Setup                                    | Snowplow events (`com.snowplowanalytics…`) | Custom events                                                                                                               |
| ---------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| No registry added (default)              | Checked against Iglu Central               | "Not checked". No request is made.                                                                                          |
| Your own registry, with or without a key | Checked                                    | Checked. A schema found in no registry is "Schema not found". If a registry failed or refused access, it is "Unverifiable". |
| A private registry, no key set           | Checked                                    | The registry answers 404 for schemas it hides, so they show "Not found, or private (no key set)".                           |
| `validation: false`                      | No schema state                            | No schema state. No schema is downloaded.                                                                                   |

Registries are asked in this order: those added in the panel, then those in the wrapper config in the order the trackers are wrapped, then Iglu Central. The first one that has the schema wins, and the panel shows its name.

A registry is a base URL, and the plugin requests `{base}/schemas/{vendor}/{name}/{format}/{version}`. Both Iglu Server and static repositories serve schemas at that path. Requests time out after 5 seconds.

With `validation: false`, the plugin downloads no schemas and runs no checks for that tracker. If no tracker uses validation, the panel hides the schema column, Registries and Recheck.

### Why custom vendors are not sent to Iglu Central

When Iglu Central is the only registry, the plugin never asks it about vendors other than `com.snowplowanalytics`. Two reasons:

- Iglu Central is a public server. Asking it would send your private schema names to it.
- An offline machine still shows "Not checked" instead of "Unverifiable".

The cost: third-party vendor schemas hosted on Iglu Central are not checked until you add a registry. A missing schema from a Snowplow vendor is still "Schema not found", because it is probably a typo.

### No registry key?

The plugin needs the schema files, not the key. Serve a folder of schemas as a static registry. Put each schema in a file named after its version, with no extension:

```text
snowplow/schemas/com.acme/add_to_cart/jsonschema/1-0-0
```

The file must contain its `self` block. Serve the folder:

```sh
python3 -m http.server 8099 --bind 127.0.0.1 --directory snowplow
```

Then add a registry in the panel (or in the wrapper config) whose base URL is the parent of `schemas/`:

| Target                   | Base URL                                                        |
| ------------------------ | --------------------------------------------------------------- |
| iOS simulator            | `http://localhost:8099`                                         |
| Android emulator         | `http://10.0.2.2:8099`                                          |
| Android device over USB  | `http://localhost:8099`, after `adb reverse tcp:8099 tcp:8099`  |
| Device on the same Wi-Fi | `http://<computer IP>:8099`, with the server bound to `0.0.0.0` |

This is plain HTTP. Default debug builds allow it to these addresses. A project with a custom network security configuration may not.

The plugin ignores the content type of the answer, because simple file servers do not send JSON's.

### Local copies go stale

"Valid schema" means valid against the copy in the registry shown, which may differ from the one your pipeline uses. The panel shows which registry supplied each schema. Use **Recheck** after you change a schema: it downloads again both missing and found schemas, and bypasses the HTTP cache.

## Keys and who can read them

A key is typed in the panel, never in code. The panel keeps it in `sessionStorage` under the registry URL and sends it to the app, which keeps it in memory. The plugin sends it as the `apikey` header, which [Iglu Server](https://docs.snowplow.io/docs/api-reference/iglu/iglu-repositories/iglu-server.md) expects, and only to the registry's own base URL.

- **Other panels can read it.** `sessionStorage` is readable by the other Rozenite panels, which share the same origin. Do not use a key you would not show to them.
- **It is written nowhere else.** The plugin never writes the key to `localStorage` or AsyncStorage. It never appears in this plugin's exports, logs or agent answers; the app only reports "key set".
- **Network inspectors can see it.** The header is visible in them. Use a read-only key limited to one vendor.
- **A redirect may forward it.** React Native follows redirects by itself, and on Android the `apikey` header reaches the new origin. If a request with a key ends on another origin, the plugin marks that registry as failed with "redirected to another host: the key may have been sent there", and the panel shows the warning beside the registry. The plugin keeps sending the key on later requests, because you entered it for that URL. Fixing the registry or removing the key is up to you.
- **A URL change drops it.** If a registry's URL changes, its key is dropped.

What survives, and what does not:

| Event                        | Key and panel registries                                                       |
| ---------------------------- | ------------------------------------------------------------------------------ |
| App reload, panel open       | The panel sends them again                                                     |
| DevTools closed, app running | They stay in the app, so agents can use them                                   |
| App reload, DevTools closed  | The app loses them. Only config registries and Iglu Central are used.          |
| DevTools reopened            | Type the key again if the window was closed. Panel registries are still there. |

Registries added in the panel are stored in `localStorage`, which every project that uses the same Metro address shares. Registries from the wrapper config are read-only in the panel.

## Agent tools

When `useSnowplowDevTools()` is mounted, coding agents can read the same events and errors through [Rozenite for Agents](https://www.rozenite.dev/docs/agent/overview). All tools are read-only. They use the registries and keys the app already holds.

| Tool            | Returns                                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `list-trackers` | Namespace, endpoint, event count and whether validation is on                                                                           |
| `list-events`   | Paginated events, newest first, filterable by `namespace`, `name`, `delivery` and `schemaState`. Takes `limit` (1 to 100) and `cursor`. |
| `get-event`     | One full event (`namespace` and `eid`), with entities and errors                                                                        |

The agent domain is the package name:

```sh
npx rozenite agent targets
npx rozenite agent rozenite-snowplow-plugin
npx rozenite agent rozenite-snowplow-plugin list-events --schemaState invalid --limit 20
```

The package also publishes typed descriptors on `rozenite-snowplow-plugin/sdk`:

```ts
import { createAgentClient } from '@rozenite/agent-sdk'
import { snowplowTools } from 'rozenite-snowplow-plugin/sdk'

const client = createAgentClient()

const trackers = await client.withSession((session) => session.tools.call(snowplowTools.listTrackers))
```

**Limit:** on React Native 0.76 to 0.84, an agent session and DevTools cannot be connected together.

## Known limits

Delivery:

- **An event over `maxPostBytes`** is sent once and never queued. If it fails, the panel may show "Waiting for retry" although the event is lost.
- **A full tracker queue** drops the oldest events silently. The panel then shows "Waiting for retry" or "Queued" forever for them.
- **A tracker `filter`** drops events before the plugin sees them. They do not appear.
- **"Delivered"** means the collector answered 2xx, not that the pipeline accepted the event. It is final: a later failure for the same event is ignored.
- **"Waiting for retry"** is the last known outcome. The tracker retries at the next flush (the next event or `tracker.flush()`), not on a timer.

Validation:

- **The plugin is not Snowplow's validator.** It validates with [`@cfworker/json-schema`](https://github.com/cfworker/cfworker/tree/main/packages/json-schema) (draft-4). It can disagree with your pipeline.
- **Enrichment errors are not detected.** They happen on the server.
- **Length limits on standard fields** such as `se_category`, which Enrich enforces, are not checked.
- **Registry order** can differ from the pipeline's, which can use another order based on vendor prefix and priority.
- **A 403 from a registry** counts as a failure, not as "not found". Snowplow treats it as not found.
- **Keywords that cannot be checked** are removed, and the rest is validated. Errors still make the part Invalid. Otherwise it is Unverifiable. These are:
  - formats that only Snowplow enforces, such as `phone` or `color`
  - `ipv4` and `duration`, whose rules differ between the two validators
  - `regex`, because the library checks it as a JavaScript pattern and Snowplow as a Java one
  - `email`, when the domain ending is not in a short list of common ones, because Snowplow checks it against its own list
  - patterns that JavaScript cannot compile with the `u` flag
- **The whole part is Unverifiable** if such a keyword is under `not`, `oneOf` or `anyOf`, is a `patternProperties` key, or is in a schema that uses `$ref`. A non-local `$ref`, or a `$ref` in a schema with a nested `id`, is Unverifiable too.
- **Other schema dialects** than Iglu or draft-4 are Unverifiable. Keywords newer than draft-4 are ignored, as Snowplow ignores them, and listed as "ignored by Snowplow".
- **`$supersededBy`:** the plugin follows one hop, from the same registry, and shows "validated with X".

Events:

- **Events are kept in memory.** 500 per tracker by default, and they are lost when the app reloads.
- **Events from a previous session.** The tracker keeps its queue in AsyncStorage. If a callback reports an event the plugin never saw since the JavaScript runtime started, the plugin adds it, flags it "previous session" and validates it. **Clear** empties the buffer, but cleared events do not come back.

Not supported in this version: Snowplow Micro as a validator, reading schema files directly, the Console Data Structures API, Snowplow Signals, bad row import and collector switching.

## Personal data

Event payloads can contain personal data. The panel shows it, the JSON export contains it, and agent tools return it. Keep exports and agent answers out of places where that data should not go.

## Not affiliated with Snowplow

This is an independent open source project. It is not affiliated with, endorsed by or sponsored by Snowplow.

## Licence

[MIT](LICENSE)
