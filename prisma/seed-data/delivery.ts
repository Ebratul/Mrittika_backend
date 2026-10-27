export interface ZoneSeed {
  slug: string;
  nameBn: string;
  nameEn: string;
}

/** Chattogram areas from the cash book's "Location / Area" column, in the order the owner listed them. */
export const DELIVERY_ZONES: readonly ZoneSeed[] = [
  { slug: 'kotowali', nameBn: 'কোতোয়ালী', nameEn: 'Kotowali' },
  { slug: 'pahartoli', nameBn: 'পাহাড়তলী', nameEn: 'Pahartoli' },
  { slug: 'akhtaruzzaman', nameBn: 'আখতারুজ্জামান', nameEn: 'Akhtaruzzaman' },
  { slug: 'evercare-area', nameBn: 'এভারকেয়ার এলাকা', nameEn: 'Evercare area' },
  { slug: 'baizid', nameBn: 'বায়েজিদ', nameEn: 'Baizid' },
  { slug: 'rawzan', nameBn: 'রাউজান', nameEn: 'Rawzan' },
  { slug: 'dc-road', nameBn: 'ডিসি রোড', nameEn: 'DC Road' },
  { slug: 'halishahar', nameBn: 'হালিশহর', nameEn: 'Halishahar' },
  { slug: 'chowkbazar', nameBn: 'চকবাজার', nameEn: 'Chowkbazar' },
  { slug: 'eidgah', nameBn: 'ঈদগাহ', nameEn: 'Eidgah' },
  { slug: 'hathazari', nameBn: 'হাটহাজারী', nameEn: 'Hathazari' },
  { slug: 'doniyalpara', nameBn: 'দানিয়ালপাড়া', nameEn: 'Doniyalpara' },
  { slug: 'rahmatganj', nameBn: 'রহমতগঞ্জ', nameEn: 'Rahmatganj' },
  { slug: 'lalkhan-bazar', nameBn: 'লালখান বাজার', nameEn: 'Lalkhan Bazar' },
];

/** Riders named in the cash book. Phone numbers are added by an admin; none are committed. */
export const RIDERS: readonly string[] = ['Rocky', 'Rifat', 'Ariyan', 'Irfan'];
