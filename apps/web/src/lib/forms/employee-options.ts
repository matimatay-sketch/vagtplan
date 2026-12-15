/** Organization-wide on/off options for the employees (Opsætning → Medarbejdernes muligheder). */
export const EMPLOYEE_OPTIONS = [
  "availability_enabled",
  "geofence_enabled",
  "quick_actions_enabled",
  "notification_bell_enabled",
  "mileage_routing_enabled",
] as const;
export type EmployeeOption = (typeof EMPLOYEE_OPTIONS)[number];
