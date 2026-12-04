CREATE SEQUENCE IF NOT EXISTS agency_code_seq START WITH 1 INCREMENT BY 1 NO CYCLE;
SELECT setval(
  'agency_code_seq',
  GREATEST(
    COALESCE(MAX((substring(code FROM '^AG-([0-9]+)$'))::bigint), 0),
    1
  ),
  COALESCE(MAX((substring(code FROM '^AG-([0-9]+)$'))::bigint), 0) > 0
)
FROM "Agency";

CREATE SEQUENCE IF NOT EXISTS user_employee_code_seq START WITH 1 INCREMENT BY 1 NO CYCLE;
SELECT setval(
  'user_employee_code_seq',
  GREATEST(
    COALESCE(MAX((substring("employeeCode" FROM '([0-9]+)$'))::bigint), 0),
    1
  ),
  COALESCE(MAX((substring("employeeCode" FROM '([0-9]+)$'))::bigint), 0) > 0
)
FROM "User";
