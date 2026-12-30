// Paste your Firebase project's web settings here. These values are meant to be public:
// they say which project to talk to. The logins and firestore.rules are what protect the data.
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: ''
};

// People sign in with a short name such as "dad". This is added after it to make the
// address Firebase needs. No mail is ever sent there.
export const LOGIN_DOMAIN = 'example.com';
