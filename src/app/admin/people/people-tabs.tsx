import { SectionTabs } from "@/components/shell/section-tabs";

// People, Departments, Designations and Guests are views of one section
// ("People & departments" in the sidebar).
const TABS = [
  { key: "people", label: "People", href: "/admin/people" },
  { key: "departments", label: "Departments", href: "/admin/people/departments" },
  { key: "designations", label: "Designations", href: "/admin/people/designations" },
  // Visitors who used guest access (owner, 09-12-2026).
  { key: "guests", label: "Guests", href: "/admin/people/guests" },
] as const;

export function PeopleTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return <SectionTabs label="People, departments, designations and guests" tabs={TABS} active={active} />;
}
