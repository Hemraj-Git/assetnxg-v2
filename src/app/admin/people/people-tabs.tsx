import { SectionTabs } from "@/components/shell/section-tabs";

// People, Departments and Designations are views of one section ("People &
// departments" in the sidebar).
const TABS = [
  { key: "people", label: "People", href: "/admin/people" },
  { key: "departments", label: "Departments", href: "/admin/people/departments" },
  { key: "designations", label: "Designations", href: "/admin/people/designations" },
] as const;

export function PeopleTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return <SectionTabs label="People, departments and designations" tabs={TABS} active={active} />;
}
