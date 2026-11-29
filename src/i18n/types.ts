import pl from './messages/pl.json';

// next-intl v4 reads message types from AppConfig, so `t('missing.key')` fails to compile.
declare module 'next-intl' {
  interface AppConfig {
    Messages: typeof pl;
  }
}
