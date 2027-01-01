// Sidebar route metadata
export interface RouteInfo {
  path: string;
  title: string;
  iconType: string;
  icon: string;
  class: string;
  groupTitle: boolean;
  badge: string;
  badgeClass: string;
  roles?:string[] ;
  /** Not shown to an account that has one of these roles (2027-01-02: the admin's library for a coach-administrator). */
  hideForRoles?: string[];
  submenu?: RouteInfo[];
  /** Other pages that light this entry (e.g. the « Photos » tab of « Progress »). */
  activeOn?: string[];
  isExpanded?: boolean;
  isActive?: boolean;
  /** Team of coaches (TEAM-10): shown in a team space only when this module is opened to the assistant. */
  module?: 'TRAINING' | 'NUTRITION' | 'TRACKING' | 'CHAT' | 'NOTES' | 'PHOTOS';
  /** Team of coaches (TEAM-10): the head coach's own page, never shown in a team space. */
  ownerOnly?: boolean;
}
