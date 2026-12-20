/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __LAST_UPDATED__: string;
declare const __LAST_UPDATED_ISO__: string;
declare const __GIT_SHA__: string;
declare const __CHANGELOG_ENTRIES__: Array<{
  hash: string;
  author: string;
  date: string;
  subject: string;
}>;
