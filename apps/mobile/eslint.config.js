import { browser } from '@cecaw/config/eslint';
import reactHooks from 'eslint-plugin-react-hooks';

const config = [
  ...browser,
  reactHooks.configs.flat['recommended-latest'],
];

export default config;
