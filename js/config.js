// Address of the Firebase Realtime Database that holds shared score books, without a slash at the end.
// Empty: sharing is switched off and everything stays on the device. The address is not a secret; see firebase/database.rules.json.
const DB_URL = '';
const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
/** On a local preview `tenbako.db` in localStorage can point to tools/mock-db.mjs. */
export const DB = (local && localStorage.getItem('tenbako.db')) || DB_URL;
