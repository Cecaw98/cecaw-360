-- Création uniquement ; les lectures par agence restent bornées aux périmètres attribués.
INSERT INTO "Permission" (id,code,resource,action,scope) VALUES (gen_random_uuid(),'agency:manage:GLOBAL','agency','manage','GLOBAL') ON CONFLICT(code) DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionId") SELECT r.id,p.id FROM "Role" r JOIN "Permission" p ON p.code='agency:manage:GLOBAL' WHERE r.code='ADMIN_IT' ON CONFLICT DO NOTHING;
