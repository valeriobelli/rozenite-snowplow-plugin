import { RuleConfigSeverity, type UserConfig } from '@commitlint/types'

const config: UserConfig = {
	extends: ['@commitlint/config-conventional'],
	rules: {
		'body-max-line-length': [RuleConfigSeverity.Disabled],
		'footer-max-line-length': [RuleConfigSeverity.Disabled],
		'header-max-length': [RuleConfigSeverity.Error, 'always', 100],
		'scope-empty': [RuleConfigSeverity.Error, 'always'],
		'type-enum': [
			RuleConfigSeverity.Error,
			'always',
			['feat', 'fix', 'docs', 'refactor', 'deps', 'test', 'ci', 'build', 'revert'],
		],
	},
}

export default config
