export type Profile = {
  fields: Record<string, string>;
  education: { school: string; degree: string; field: string; start: string; end: string; notes: string }[];
  work: { company: string; role: string; start: string; end: string; description: string }[];
  custom: { label: string; value: string }[];
};

export const FIELD_GROUPS: { title: string; fields: { key: string; label: string; wide?: boolean }[] }[] = [
  {
    title: "Personal",
    fields: [
      { key: "first_name", label: "First name" },
      { key: "last_name", label: "Last name" },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "date_of_birth", label: "Date of birth" },
      { key: "nationality", label: "Nationality" },
    ],
  },
  {
    title: "Address",
    fields: [
      { key: "address", label: "Street address", wide: true },
      { key: "city", label: "City" },
      { key: "region", label: "State / region" },
      { key: "postal_code", label: "Postal code" },
      { key: "country", label: "Country" },
    ],
  },
  {
    title: "Links",
    fields: [
      { key: "website", label: "Website / portfolio" },
      { key: "linkedin", label: "LinkedIn" },
      { key: "github", label: "GitHub" },
      { key: "other_link", label: "Other link" },
    ],
  },
  {
    title: "Preferences",
    fields: [
      { key: "work_authorization", label: "Work authorization" },
      { key: "notice_period", label: "Notice period / start date" },
      { key: "salary_expectation", label: "Salary expectation" },
      { key: "summary", label: "Short bio", wide: true },
    ],
  },
];

export function emptyProfile(): Profile {
  return { fields: {}, education: [], work: [], custom: [] };
}
