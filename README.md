# workra

a workspace for freelancers, one room per client. the hours, tasks, files and messages of a client stay together, and at the end of the month the room prints a statement.

i built this for myself. i kept losing context between a timer app, a notes doc, and whatever chat thread the client was in.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/front-still-dark.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/front-still.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/front-dark.webp">
  <img src="docs/front.webp" alt="a walk through the front page: a room with a door, over it the name of a client, behind it the next room and the next client, and at the very end a statement on the wall, close enough to read">
</picture>

one room per client, one statement at the end. the front page takes that at its word: scrolling walks through the rooms, and the sheet on the last wall is a real statement.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/today-dark.png">
  <img src="docs/today.png" alt="the start page with a clock running, the log of the day, what is coming up, the hours of this week and what the others did">
</picture>

## what it does

you say what you are about to do and start the clock. it runs on the server, so a reload or a closed laptop doesn't lose it, and every tab shows the same one. if you forget to stop it, you put in when you really did. time can also be added and corrected by hand, on a timesheet with a week per page. every change to logged time is kept, with who made it and what it said before.

each client has a room with tasks, dates, files and their versions, and a chat that updates by itself. its owner lets people in one at a time. a client reads along, writes in the chat and adds files. a collaborator also tracks time and looks after tasks and dates. rates and amounts are for the owner, until they send a report that has them.

the report covers any stretch of days up to a year, for everybody or for one person. with an hourly rate it is a statement with amounts and tax, without one a list of hours. it comes as a pdf, a csv, or a link that shows this one report to someone without an account and stops working on the day you choose.

with an anthropic api key there is also a button that has a language model write a first draft of the paragraph on top of a report, or of the line you leave when you stop the clock. it gets the name of the room, the logged work and the task titles, and nothing else. without a key there is no button.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/report-dark.png">
  <img src="docs/report.png" alt="the report of a room as its owner sees it: a statement with both addresses, one line per session and its amount, next to the buttons for pdf, csv and a link">
</picture>

the people and clients in the pictures are made up. they come with the demo.

## try it

```bash
npm install
npm run demo
```

this needs node (22.13, 24, or 26 and up) and nothing else. it runs both apps on a mongodb in memory, which it fetches the first time, with a freelancer, her helper, a client and most of a year of work in it. when you stop it, all of that is gone.

## run it for real

### with docker

one https address with caddy in front, both apps and a mongodb behind it. needs docker engine 25 or newer.

```bash
cp .env.example .env                      # MONGO_PASSWORD, and your domain if you have one
cp apps/api/.env.example apps/api/.env    # ACCESS_TOKEN_SECRET. compose fills in the rest
docker compose up --build --detach --wait
```

then open your domain. without one it is https://localhost, with a certificate your browser has never heard of. only caddy has open ports, and neither app runs as root. the volumes `mongo-data` and `uploads` hold everything worth backing up.

### without docker

a mongodb (tested with 7 and 8) and the two apps:

```bash
npm ci
cp apps/api/.env.example apps/api/.env    # MONGODB_URI, ACCESS_TOKEN_SECRET, WEB_ORIGIN
NEXT_PUBLIC_API_URL=https://api.example.com npm run build
npm start -w @workra/api                  # port 4000
npm start -w @workra/web                  # port 3000
```

- put https in front. the sign-in cookie is only sent over it.
- `WEB_ORIGIN` is the address people type, to the letter. the api takes sign-ins from nowhere else.
- both apps have to be on one site, like `app.example.com` and `api.example.com`. or give them one address and let the proxy send `/api/*` and `/socket.io/*` to the api, as the `Caddyfile` does. then leave `NEXT_PUBLIC_API_URL` out.
- behind a proxy, set `TRUST_PROXY=1`. otherwise everyone signing in looks like one visitor, and their wrong passwords are added up.
- uploads go to `apps/api/uploads`, or to s3, r2 or minio with `STORAGE_DRIVER=s3`.

every setting is in `apps/api/.env.example` with its default.

### admin, and forgotten passwords

neither has a button, on purpose. an admin sees `/admin`, with counts, people and rooms, and nothing from inside a room. and since no mail goes out from here, a forgotten password is up to whoever runs the server: the second command prints a new one and signs the person out everywhere.

```bash
npm run make-admin -w @workra/api -- you@example.com
npm run new-password -w @workra/api -- them@example.com

# with docker
docker compose exec api node dist/make-admin.js you@example.com
docker compose exec api node dist/new-password.js them@example.com
```

## work on it

```bash
npm run dev:api      # port 4000. needs apps/api/.env and a mongodb
npm run dev:web      # port 3000
npm run lint
npm run typecheck
npm test             # the api tests use a real mongodb, in memory
npm run test:e2e     # builds both apps and works in them, in three browsers and on two phones
```

the last one needs `npx playwright install` once. ci runs all of these on every push, and starts the docker setup from scratch as well.

```
apps/api           express, mongoose, socket.io
apps/web           next.js, tailwind
packages/shared    schemas, roles, dates and money, for both of them
tests/e2e          playwright
```

a few things that are the way they are for a reason:

- who may do what is one table, `packages/shared/src/roles.ts`. the api checks it on every call, the web app reads it to hide what would be refused. a test tries the routes of a room as its owner, a collaborator, a client, a stranger and someone who was taken out, and fails if there is a route it doesn't know.
- live updates say that something changed, not what. the browser then asks again, through the same checks as always, so a socket can't tell anyone more than the api would.
- money is counted in whole cents. each line is rounded by itself and the total adds up the rounded lines, so a statement agrees with a calculator. an entry keeps the rate it was logged at.
- days belong to whoever is looking. an evening in new york isn't filed under tomorrow because the server lives in utc. a statement says which time zone it means.
- a shared link is a copy from the moment it was made. a later correction doesn't change what the client was sent.
- the sign-in cookie changes each time it is used. when an old one turns up again later, somebody has a copy, and that sign-in ends for both of them.
- the rooms on the front page are drawn without a library, and the light in them is worked out beforehand. `node apps/web/scripts/bake-rooms.ts` follows rays through them for about a minute and leaves a picture of 128 kb. it has to run again when somebody moves a wall in `apps/web/scene/plan.ts`, and a test notices if it didn't. whoever asked for less motion or has no graphics chip gets still pictures, and without webgl it is a page like any other.
- uploads are judged by their bytes and not by what the browser says they are, and programs are turned away. a download link lasts two minutes.

## what it doesn't do

- it is not an invoice. the statement has no number and no legal wording, it is what you attach to one.
- it doesn't send mail. invites and shared links are yours to pass on.
- it runs as one api process. open connections and rate limits live in its memory, so a second one would know half of it.
- there is no button to delete an account.

## coming from version one

version one is everything before december 2026. the api brings an old database up to date the first time it starts. nothing people made gets lost, but version one can't read the result, so make a backup first.

### what people will notice

- everyone signs in once more. passwords stay as they are, only new ones need 10 characters.
- the six letter room codes no longer work, and neither do links with one in them. the owner invites people from the people page of a room. an invite lets one person in, once, within a week.
- whoever joined with a code is a collaborator, because version one had nothing else to offer. on the people page the owner can make the clients clients.
- old hours have no rate of their own. they are billed at whatever rate the room has now.
- files uploaded at the same moment under one name could end up as two files, both of them the latest version. they are one history now. accents that came out garbled in file names are repaired.
- reports are inside each room, and the start page is called today. the old addresses still work.

### what is gone

- the sentences that filled in for a language model when there was no key, and the recap that asked one every time somebody opened the start page.
- for scripts: `GET /rooms/:id/invite`, `GET /rooms/:id/session-stats`, `GET /users/me/daily-recap`, `POST /rooms/:id/report/ai-summary` and `POST /sessions/active/suggest-summary`. the pdf moved from `?format=pdf` to `POST /rooms/:id/report/pdf`. sockets send `room:changed` and `user:changed`, and nothing else.

### settings

| in version one | now |
| --- | --- |
| `ACCESS_TOKEN_TTL=15m` | `ACCESS_TOKEN_TTL_MINUTES=15` |
| `REFRESH_TOKEN_TTL=7d` | `SESSION_TTL_DAYS=14` |
| `REFRESH_TOKEN_SECRET`, `STORAGE_PUBLIC_URL`, `AI_MAX_TOKENS`, `SENTRY_DSN` | not used, delete them |

the api names what is left of these when it starts. it doesn't start at all with the `ACCESS_TOKEN_SECRET` from the old example file, because everybody can read that one on github.

### moving with docker

uploads used to be inside the api container, with no volume, and go away with it. and mongodb only reads its password when the volume is new, so an old volume keeps the old one until you change it. in this order:

```bash
# version one is still running: save the database and the uploads
docker compose exec -T mongo sh -c 'mongodump -u workra -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db workra --archive --gzip' > workra-v1.gz
docker compose cp api:/app/apps/api/uploads uploads-v1

# start this one with the old password: MONGO_PASSWORD=workra_dev in .env, unless you had
# set another. no need for the cp if you have a .env already
git pull
cp .env.example .env
docker compose build
docker compose run --rm --no-deps -T -v ./uploads-v1:/from:ro api cp -r /from/. /data/uploads
docker compose up --detach --wait

# change it, put what this prints into .env as MONGO_PASSWORD, and start again
new=$(openssl rand -hex 24); echo $new
docker compose exec mongo mongosh admin -u workra -p workra_dev --eval "db.changeUserPassword('workra', '$new')"
docker compose up --detach --wait
```

caddy answers on 80 and 443 now. ports 3000, 4000 and 27017 are closed.

### moving without docker

`mongodump`, `git pull`, then the steps under "without docker". uploads stay where they are, in `apps/api/uploads`.

## license

not yet decided.
