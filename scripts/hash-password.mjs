import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ITERATIONS = 100_000;
const KEY_LENGTH = 32;

function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha256');
  return `pbkdf2$${ITERATIONS}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

async function main() {
  const argPassword = process.argv[2];
  let password = argPassword;

  if (!password) {
    const rl = createInterface({ input, output });
    try {
      password = await rl.question('Enter admin password (min 8 chars): ');
    } finally {
      rl.close();
    }
  }

  if (!password || password.length < 8) {
    console.error('Error: password must be at least 8 characters.');
    process.exit(1);
  }

  const masterKey = randomBytes(32).toString('base64');
  const sessionSecret = randomBytes(32).toString('base64');
  const passwordHash = hashPassword(password);

  console.log('');
  console.log('APP_ENV=development');
  console.log(`MASTER_ENCRYPTION_KEY=${masterKey}`);
  console.log(`SESSION_SECRET=${sessionSecret}`);
  console.log('ADMIN_USERNAME=admin');
  console.log(`ADMIN_PASSWORD_HASH=${passwordHash}`);
  console.log('');
  console.log('IMPORTANT: Back up MASTER_ENCRYPTION_KEY offline. Never store it in R2 or Git.');
}

main();
