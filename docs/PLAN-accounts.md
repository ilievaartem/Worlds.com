# Persistent accounts and social features

Use the existing React/TypeScript client and Node room server. New server code
uses TypeScript with separate HTTP controller, account service and Prisma DAL.
PostgreSQL stores users, hashed passwords, expiring hashed sessions, friend
requests, private internal mail and room grants. This is a single Worlds
community, not the unrelated AutoFix multi-tenant domain.

Cookie authentication must protect both HTTP and WebSocket identity. Guests
cannot claim registered names. Account/session changes reconnect sockets;
logout revokes authenticated sockets. Private rooms require server-side grants
for joining, including direct WebSocket joins. Only administrators manage grants.
No external email delivery is implied by internal mail.

Check register/login/logout, profile persistence, friend acceptance, mail privacy,
access denial, forged identities and browser UI through Docker/Playwright.
