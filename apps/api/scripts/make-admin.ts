import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import { User } from '../src/models/user.model.js';

// there is no way to become an admin over http, on purpose.
const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error('usage: npm run make-admin -w @workra/api -- someone@example.com [--remove]');
  process.exit(1);
}
const role = flag === '--remove' ? 'user' : 'admin';

await connectDatabase();
const user = await User.findOneAndUpdate({ email: email.toLowerCase() }, { $set: { role } });
await disconnectDatabase();
if (!user) {
  console.error(`no account for ${email}`);
  process.exit(1);
}
console.log(`${user.email} is now ${role === 'admin' ? 'an admin' : 'a regular user'}`);
