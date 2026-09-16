import { randomUUID } from 'crypto';
import { varchar } from 'drizzle-orm/mysql-core';

/**
 * Standard primary key column used on every table: a 36-character UUID
 * string, generated automatically in JavaScript before each insert.
 * (MySQL, unlike Postgres, has no built-in "generate a random UUID by
 * default" column type, so we generate it ourselves here.)
 */
export function idColumn() {
  return varchar('id', { length: 36 })
    .primaryKey()
    .$defaultFn(() => randomUUID());
}

/**
 * Standard "foreign key" column - a column that stores another table's
 * UUID to link two records together (e.g. an appointment's patientId
 * pointing at a row in the patients table).
 */
export function refColumn(name: string) {
  return varchar(name, { length: 36 });
}