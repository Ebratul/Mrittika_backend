/** Party sizes a dala is sold for (business-rules.md §1.1; check constraint ProductVariant_persons_check). */
export const DALA_PERSON_COUNTS = [2, 3, 4, 6, 8, 10] as const;
export type DalaPersons = (typeof DALA_PERSON_COUNTS)[number];
