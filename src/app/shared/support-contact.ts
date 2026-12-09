/**
 * YoCoach support (2026-12-09): the address the phone app's settings open (« Contacter le support »,
 * lib/core/chat/chat_safety.dart) and the one shown in Réglages › Compte › Aide. Kept here so the menu of every page
 * can use it without loading the settings page.
 */
export const SUPPORT_EMAIL = 'yocoach.support@gmail.com';

export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;
