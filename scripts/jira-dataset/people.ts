/**
 * The fictional people used by the demo dataset. curate.ts writes their names
 * into import.csv and seed-people.ts creates their accounts, so both must read
 * this one list. The faker version is pinned in package.json: another version
 * can produce other names from the same seed, so after an upgrade rewrite the
 * name columns of import.csv to match (tests/import/demo-dataset.test.ts).
 */
import { en, Faker } from "@faker-js/faker";

const faker = new Faker({ locale: [en] });
faker.seed(20261228);

export const PEOPLE: readonly string[] = faker.helpers.uniqueArray(() => `${faker.person.firstName()} ${faker.person.lastName()}`, 12);
