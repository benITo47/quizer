// Tests run against the Firestore emulator: `npm test` starts it through gcloud.
process.env.ADMIN_KEY = 'test-admin-key';
process.env.NODE_ENV = 'test';
process.env.GOOGLE_CLOUD_PROJECT ||= 'quizer-test';
process.env.FIRESTORE_EMULATOR_HOST ||= 'localhost:8681';
