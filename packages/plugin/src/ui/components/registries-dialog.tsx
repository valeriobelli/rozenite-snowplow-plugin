import type { InputProps } from '@rozenite/ui'
import { Alert, Badge, Button, Card, Column, Dialog, Field, IconButton, Input, Row, Text, Trash2 } from '@rozenite/ui'
import type { ChangeEvent } from 'react'
import { useCallback, useMemo, useState } from 'react'

import type { RegistryView } from '../../shared/protocol'
import type { Device } from '../use-device'

type Registries = Pick<Device, 'config' | 'registries' | 'setConfig' | 'testRegistry'>

type TestResult = Awaited<ReturnType<Device['testRegistry']>>

interface Props {
	device: Registries
	onOpenChange: (open: boolean) => void
	open: boolean
}

interface RegistryProps {
	device: Registries
	registry: RegistryView
}

interface TextFieldProps {
	label: string
	onChange: (value: string) => void
	placeholder: string
	type: InputProps['type']
	value: string
}

interface TestConnectionProps {
	testRegistry: Device['testRegistry']
	url: string
}

interface AddRegistryProps {
	device: Registries
}

const RESULT_TEXT: Record<Exclude<TestResult['kind'], 'failed'>, string> = {
	ok: 'Connected',
	rejected: 'Key rejected',
	untestable: 'key cannot be tested here',
}

const resultText = (result: TestResult) => (result.kind === 'failed' ? result.reason : RESULT_TEXT[result.kind])

const withoutKey = (keys: Record<string, string>, url: string) =>
	Object.fromEntries(Object.entries(keys).filter(([keyUrl]) => keyUrl !== url))

const hasKey = (device: Registries, { keySet, url }: RegistryView) => keySet || Object.hasOwn(device.config.keys, url)

const TextField = ({ label, onChange, placeholder, type, value }: TextFieldProps) => {
	const input = useMemo(() => <Input type={type} />, [type])
	const change = useCallback((event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value), [onChange])

	return (
		<Field className="min-w-0 flex-1">
			<Field.Label>{label}</Field.Label>
			<Field.Control autoComplete="off" onChange={change} placeholder={placeholder} render={input} value={value} />
		</Field>
	)
}

const TestConnection = ({ testRegistry, url }: TestConnectionProps) => {
	const [result, setResult] = useState<null | TestResult>(null)

	const test = useCallback(() => {
		setResult(null)
		void testRegistry(url).then(setResult)
	}, [testRegistry, url])

	return (
		<Row align="center" gap={2}>
			<Button onClick={test} size="sm" tone="neutral" variant="outline">
				Test connection
			</Button>
			{result === null ? null : <Text variant="caption">{resultText(result)}</Text>}
		</Row>
	)
}

const KeyField = ({ device, registry }: RegistryProps) => {
	const [key, setKey] = useState('')
	const { config, setConfig } = device

	const saveKey = useCallback(() => {
		setConfig({ ...config, keys: { ...config.keys, [registry.url]: key } })
		setKey('')
	}, [config, key, registry.url, setConfig])

	const removeKey = useCallback(
		() => setConfig({ ...config, keys: withoutKey(config.keys, registry.url) }),
		[config, registry.url, setConfig]
	)

	return (
		<Row align="end" gap={2}>
			<TextField label="Key" onChange={setKey} placeholder="Iglu API key" type="password" value={key} />
			<Button disabled={key.trim() === ''} onClick={saveKey} size="sm">
				Set key
			</Button>
			{hasKey(device, registry) ? (
				<Button onClick={removeKey} size="sm" tone="neutral" variant="outline">
					Remove key
				</Button>
			) : null}
		</Row>
	)
}

const RemoveRegistry = ({ device, registry }: RegistryProps) => {
	const { config, setConfig } = device

	const remove = useCallback(
		() =>
			setConfig({
				keys: withoutKey(config.keys, registry.url),
				registries: config.registries.filter(({ url }) => url !== registry.url),
			}),
		[config, registry.url, setConfig]
	)

	return (
		<IconButton label="Remove" onClick={remove} size="sm" tone="danger" variant="ghost">
			<Trash2 />
		</IconButton>
	)
}

const RegistryCard = ({ device, registry }: RegistryProps) => {
	const section = useMemo(() => <section aria-label={registry.name} />, [registry.name])

	return (
		<Card render={section}>
			<Card.Header>
				<Text variant="heading">{registry.name}</Text>
				{registry.source === 'panel' ? null : (
					<Badge tone="neutral" variant="outline">
						read-only
					</Badge>
				)}
				{hasKey(device, registry) ? <Badge tone="neutral">key set</Badge> : null}
				{registry.source === 'panel' ? <RemoveRegistry device={device} registry={registry} /> : null}
			</Card.Header>
			<Card.Body>
				<Column gap={2}>
					<Text variant="code">{registry.url}</Text>
					{registry.warning === null ? null : <Alert tone="warning">{registry.warning}</Alert>}
					{registry.source === 'central' ? null : <KeyField device={device} registry={registry} />}
					<TestConnection testRegistry={device.testRegistry} url={registry.url} />
				</Column>
			</Card.Body>
		</Card>
	)
}

const AddRegistry = ({ device }: AddRegistryProps) => {
	const [name, setName] = useState('')
	const [url, setUrl] = useState('')
	const { config, setConfig } = device

	const add = useCallback(() => {
		setConfig({ ...config, registries: [...config.registries, { name: name.trim(), url }] })
		setName('')
		setUrl('')
	}, [config, name, setConfig, url])

	return (
		<Row align="end" gap={2}>
			<TextField label="Name" onChange={setName} placeholder="Acme dev" type="text" value={name} />
			<TextField label="URL" onChange={setUrl} placeholder="https://iglu.example.com/api" type="url" value={url} />
			<Button disabled={name.trim() === '' || url.trim() === ''} onClick={add} size="sm">
				Add registry
			</Button>
		</Row>
	)
}

export const RegistriesDialog = ({ device, onOpenChange, open }: Props) => (
	<Dialog onOpenChange={onOpenChange} open={open}>
		<Dialog.Content>
			<Dialog.Header>
				<Dialog.Title>Registries</Dialog.Title>
				<Dialog.Description>
					The app asks them in this order. The first one that has the schema wins.
				</Dialog.Description>
			</Dialog.Header>
			<Column gap={2}>
				{device.registries.map((registry) => (
					<RegistryCard device={device} key={registry.url} registry={registry} />
				))}
				<AddRegistry device={device} />
			</Column>
		</Dialog.Content>
	</Dialog>
)
