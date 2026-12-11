import oclif from 'eslint-config-oclif'

const config = [
  {ignores: ['lib/']},
  ...oclif,
]

export default config
