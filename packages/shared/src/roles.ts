export const ROOM_ROLES = ['owner', 'collaborator', 'client'] as const;
export type RoomRole = (typeof ROOM_ROLES)[number];

const everyone: readonly RoomRole[] = ROOM_ROLES;
const team: readonly RoomRole[] = ['owner', 'collaborator'];
const owner: readonly RoomRole[] = ['owner'];

// the whole access policy. the api enforces it, the web app reads it to hide what the api
// would refuse.
export const PERMISSIONS = {
  'room.read': everyone,
  'room.manage': owner,
  'money.read': owner,
  'time.track': team,
  'time.edit_any': owner,
  // whether an hour is billed. a client who reads "not billed" has a question to ask.
  'billable.read': team,
  'tasks.write': team,
  'events.write': team,
  'events.delete_any': owner,
  'files.write': everyone,
  'files.delete_any': owner,
  'chat.write': everyone,
  'report.share': owner,
} as const satisfies Record<string, readonly RoomRole[]>;

export type Permission = keyof typeof PERMISSIONS;

// what an archived room still allows: reading, printing, and its owner looking after it.
const IN_THE_ARCHIVE: ReadonlySet<Permission> = new Set<Permission>([
  'room.read',
  'room.manage',
  'money.read',
  'billable.read',
  'report.share',
]);

export function can(role: RoomRole, permission: Permission, archived = false): boolean {
  return PERMISSIONS[permission].includes(role) && (!archived || IN_THE_ARCHIVE.has(permission));
}
