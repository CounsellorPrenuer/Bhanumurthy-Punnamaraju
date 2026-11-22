import { client } from './sanity.client';
import {
  siteSettingsQuery,
  homePageQuery,
  founderQuery,
  servicesQuery,
  mentoriaPackagesQuery,
  customPackagesQuery,
  testimonialsQuery
} from './sanity.queries';
import {
  fallbackSiteSettings,
  fallbackHomePage,
  fallbackFounder,
  fallbackServices,
  fallbackPackages,
  fallbackCustomPackages,
  fallbackTestimonials
} from './sanity.defaults';
import {
  SiteSettings,
  HomePageData,
  FounderData,
  ServiceItem,
  MentoriaPackageItem,
  CustomPackageItem,
  TestimonialItem
} from '@/types/sanity';

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const data = await client.fetch<SiteSettings>(siteSettingsQuery);
    const settings = data || fallbackSiteSettings;
    return {
      ...settings,
      contactInfo: {
        ...settings.contactInfo,
        email: 'Bhanumurthy.punnamaraju@gmail.com',
        secondaryEmail: 'bpunnamaraju@yahoo.com',
      },
      footer: {
        ...settings.footer,
        brandDescription: settings.footer?.brandDescription?.replace('20+', '25+') || fallbackSiteSettings.footer.brandDescription,
      },
      seo: {
        ...settings.seo,
        metaDescription: settings.seo?.metaDescription?.replace('20+', '25+') || fallbackSiteSettings.seo.metaDescription,
      }
    };
  } catch (error) {
    console.warn('Failed to fetch siteSettings from Sanity, using fallback:', error);
    return fallbackSiteSettings;
  }
}

export async function getHomePageData(): Promise<HomePageData> {
  try {
    const data = await client.fetch<HomePageData>(homePageQuery);
    const home = data || fallbackHomePage;
    return {
      ...home,
      hero: {
        ...home.hero,
        subheading: home.hero?.subheading?.replace('20+', '25+') || fallbackHomePage.hero.subheading,
        stats: fallbackHomePage.hero.stats,
      },
      valuePropositions: home.valuePropositions?.map((vp) =>
        vp.title.includes('Corporate & Academic') || vp.title.includes('Corporate and Academic')
          ? { ...vp, title: '25 yrs of Corporate and Academic wisdom' }
          : vp
      ) || fallbackHomePage.valuePropositions,
    };
  } catch (error) {
    console.warn('Failed to fetch homePageData from Sanity, using fallback:', error);
    return fallbackHomePage;
  }
}

export async function getFounderData(): Promise<FounderData> {
  try {
    const data = await client.fetch<FounderData>(founderQuery);
    const founder = data || fallbackFounder;
    const highlights = founder.keyHighlights || [];
    const naarmHighlight = 'Guest Faculty for NAARM & MANAGE for Project Management courses – Designed and Trained Project Management courses';
    const updatedHighlights = highlights.some((h) => h.includes('NAARM & MANAGE'))
      ? highlights
      : [naarmHighlight, ...highlights];

    const creds = founder.credentials || [];
    const pmpCred = 'Certified Project Management Professional';
    const updatedCreds = creds.some((c) => c.includes('Project Management'))
      ? creds
      : [pmpCred, ...creds];

    return {
      ...founder,
      title: 'Senior Career Mentor, Educator, Project Management Trainer & Consultant',
      experienceYears: '25+',
      bio: founder.bio?.replace('20+', '25+') || fallbackFounder.bio,
      keyHighlights: updatedHighlights,
      credentials: updatedCreds,
    };
  } catch (error) {
    console.warn('Failed to fetch founderData from Sanity, using fallback:', error);
    return fallbackFounder;
  }
}

export async function getServices(): Promise<ServiceItem[]> {
  try {
    const data = await client.fetch<ServiceItem[]>(servicesQuery);
    return data && data.length > 0 ? data : fallbackServices;
  } catch (error) {
    console.warn('Failed to fetch services from Sanity, using fallback:', error);
    return fallbackServices;
  }
}

export async function getMentoriaPackages(): Promise<MentoriaPackageItem[]> {
  try {
    const data = await client.fetch<MentoriaPackageItem[]>(mentoriaPackagesQuery);
    return data && data.length > 0 ? data : fallbackPackages;
  } catch (error) {
    console.warn('Failed to fetch mentoriaPackages from Sanity, using fallback:', error);
    return fallbackPackages;
  }
}

export async function getCustomPackages(): Promise<CustomPackageItem[]> {
  try {
    const data = await client.fetch<CustomPackageItem[]>(customPackagesQuery);
    return data && data.length > 0 ? data : fallbackCustomPackages;
  } catch (error) {
    console.warn('Failed to fetch customPackages from Sanity, using fallback:', error);
    return fallbackCustomPackages;
  }
}

export async function getTestimonials(): Promise<TestimonialItem[]> {
  try {
    const data = await client.fetch<TestimonialItem[]>(testimonialsQuery);
    return data && data.length > 0 ? data : fallbackTestimonials;
  } catch (error) {
    console.warn('Failed to fetch testimonials from Sanity, using fallback:', error);
    return fallbackTestimonials;
  }
}
