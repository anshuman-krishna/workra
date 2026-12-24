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
  'tasks.write': team,
  'events.write': team,
  'files.write': everyone,
  'files.delete_any': owner,
  'chat.write': everyone,
  'report.share': owner,
} as const satisfies Record<string, readonly RoomRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: RoomRole, permission: Permission): boolean {
  return PERMISSIONS[permission].includes(role);
}
