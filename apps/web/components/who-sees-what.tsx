import { can, ROOM_ROLES, type Permission } from '@workra/shared';
import { Wide } from './ui';

// said in words, but read from the table the api goes by, so it can't promise something else
const ROWS: readonly (readonly [string, Permission])[] = [
  ['read tasks, files, dates and logged time', 'room.read'],
  ['write in the chat, add files', 'files.write'],
  ['start the clock, look after tasks and dates', 'time.track'],
  ['see rates and amounts', 'money.read'],
  ['correct the hours of others', 'time.edit_any'],
  ['let people in, take them out', 'room.manage'],
  ['send a report', 'report.share'],
];

export function WhoSeesWhat() {
  return (
    <Wide label="who may do what">
      <table className="w-full">
        <thead>
          <tr className="border-b border-ink text-left text-sm">
            <th scope="col" className="py-2 font-medium">
              in a room
            </th>
            {ROOM_ROLES.map((role) => (
              <th key={role} scope="col" className="w-28 py-2 pl-3 font-medium">
                {role === 'owner' ? 'you' : role}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([words, permission]) => (
            <tr key={permission} className="border-b border-rule">
              <th scope="row" className="py-3 pr-3 text-left font-normal">
                {words}
              </th>
              {ROOM_ROLES.map((role) => (
                <td key={role} className="py-3 pl-3">
                  {can(role, permission) ? 'yes' : <span className="text-faded">no</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Wide>
  );
}
