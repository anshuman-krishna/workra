import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import { replacePassword } from '../src/services/auth.service.js';

const [email] = process.argv.slice(2);
if (!email) {
  console.error('usage: npm run new-password -w @workra/api -- someone@example.com');
  process.exit(1);
}

await connectDatabase();
try {
  const password = await replacePassword(email);
  console.log(`${email} can sign in with ${password} and is signed out everywhere else.`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
await disconnectDatabase();
