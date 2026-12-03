import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck, BadgeDollarSign, Lock, Star, ArrowRight } from 'lucide-react'
import PageMeta from '../components/PageMeta'
import Button from '../components/Button'
import Reveal from '../components/Reveal'
import FaqAccordion from '../components/FaqAccordion'
import QuickBookWidget from '../components/QuickBookWidget'
import TestimonialCard from '../components/TestimonialCard'
import StatsBand from '../components/StatsBand'
import OccasionStrip from '../components/OccasionStrip'
import { IMAGES } from '../constants/images'
import { HOME_FLEET_CATEGORIES } from '../constants/fleet'
import { reviews as reviewsApi } from '../utils/api'
import { organizationJsonLd, faqJsonLd, GOOGLE_REVIEW_URL } from '../constants/seo'
import { HOME_FAQS, HOME_SEO_TEXT } from '../constants/homeContent'

const services = [
  { title: 'Corporate Travel', desc: 'Discreet, reliable chauffeur service for executives, VVIP guests and international travel partners.', image: IMAGES.services.corporate },
  { title: 'Airport Transfers', desc: 'Punctual VIP meet & greet transfers to and from every major terminal.', image: IMAGES.services.airport },
  { title: 'Weddings & Events', desc: 'Arrive in style on the most important days.', image: IMAGES.services.wedding },
  { title: 'Private Tours', desc: 'Bespoke sightseeing with a professional local driver.', image: IMAGES.services.tour },
]

const features = [
  { icon: ShieldCheck, title: 'Safety First', desc: 'Licensed, background-checked chauffeurs and regularly serviced vehicles.' },
  { icon: BadgeDollarSign, title: 'Transparent Pricing', desc: 'Your total is confirmed before you book — no surprise fees on arrival.' },
  { icon: Lock, title: 'Private & Discreet', desc: 'Professional, confidential service for business and personal travel alike.' },
]

// Real 5-star Google reviews, copied word for word from the BlackStone
// Google Business Profile. Shown while the live Google feed (/api/reviews)
// isn't available — Google's API can't currently serve this listing (it is
// a hidden-address, service-area profile), so these are kept by hand. Add new
// ones here as they come in; only use reviews customers posted publicly.
const testimonials = [
  {
    name: 'Seb Saad',
    role: 'Google review',
    quote: 'Great service, top-notch vehicle, very accommodating when making an on-the-fly change as well as a timing adjustment. Massive thanks to Gautam, great driving and very friendly guy. Would happily choose BC again in future',
  },
  {
    name: "Megan O'Brien",
    role: 'Google review · Wedding transport',
    quote: 'Recently used Blackstone Chauffeur to get home after our wedding. The driver arrived slightly ahead of time and had no issue waiting for us. The driver was so friendly and professional and the car was clean and tidy. Would definitely use again. Thank you!',
  },
  {
    name: 'Trivedi Keyur',
    role: 'Google review · Airport transfer',
    quote: 'Great service, pick up early at home to the airport so you are not worrying. Emails keep you informed for your return journey with pick up home excellent. The cars were really clean and the drivers totally proffessional and whilst more costly than other transport to the airport its totally worth it.',
  },
]

const homeStats = [
  { value: '5+', label: 'Years' },
  { value: '100+', label: 'Reviews' },
  { value: '700+', label: 'Customers' },
]

const faqs = HOME_FAQS

export default function Home() {
  const [googleReviews, setGoogleReviews] = useState(null)

  useEffect(() => {
    reviewsApi
      .get()
      .then((data) => setGoogleReviews(data?.configured && data.reviews?.length ? data : null))
      .catch(() => setGoogleReviews(null))
  }, [])

  return (
    <div>
      <PageMeta
        title="Auckland VVIP & Corporate Chauffeur"
        description="VVIP, corporate and airport chauffeur service in Auckland and across NZ, plus wedding cars and private tours. Book online with upfront pricing."
        jsonLd={[organizationJsonLd, faqJsonLd(faqs)]}
      />

      {/* Hero — full viewport on first glance, nav floats transparent on top */}
      <section className="relative h-screen w-full overflow-hidden bg-brand-black text-white">
        <img
          src={IMAGES.hero}
          alt="BlackStone Chauffeur BMW i7 luxury chauffeur car at a hotel entrance in Auckland"
          width="1600"
          height="1067"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-[50%_30%] opacity-65"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/20" />
        {/* On tall/narrow (mobile) screens, object-cover has to match the
            image to the box's full height with no vertical crop room, so
            the very top of the source photo (background clutter — shop
            signage, etc. — behind the car) ends up fully visible with only
            a light tint from the gradient above. This adds a second, top-
            anchored fade so that top strip is meaningfully darkened too,
            regardless of what's actually in the source photo. */}
        <div className="absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-black/70 to-transparent" />

        <div className="relative z-10 flex h-full flex-col justify-end">
          {/* Text block anchored to the bottom-left corner rather than
              vertically centered — a more editorial, "moment" feel than the
              default dead-centre hero treatment. */}
          <div className="w-full px-4 md:px-8">
            <div className="mx-auto w-full max-w-7xl">
              <div className="flex max-w-xl flex-col gap-6">
                <p className="text-sm uppercase tracking-[0.25em] text-brand-gold">
                  Auckland VVIP & Corporate Chauffeur Service
                </p>
                <h1 className="font-hero text-5xl italic leading-[1.05] tracking-tight md:text-7xl">
                  Arrive in style, every time.
                </h1>
                <p className="max-w-md text-white/70">
                  BlackStone Chauffeur is the trusted partner for VVIP guests, corporate
                  executives and international travel partners — plus airport transfers,
                  weddings and private tours, driven by professionals who put your
                  schedule first.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-10 w-full px-4 pb-8 md:px-8 md:pb-10">
            <div className="mx-auto max-w-7xl">
              <QuickBookWidget />
            </div>
          </div>
        </div>
      </section>

      {/* Stats band — white, not dark, so it doesn't sit black-on-black
          directly under the dark hero section above it. */}
      <Reveal variant="fade">
        <StatsBand
          heading="A New Standard of Luxury Travel and Comfort"
          description="BlackStone Chauffeur has proudly served VVIP guests, corporate travel partners and international visitors across New Zealand for over 5 years, delivering unmatched luxury transportation with professionalism and discretion."
          stats={homeStats}
          dark={false}
        />
      </Reveal>

      {/* Trusted strip */}
      <section className="border-b border-black/10 bg-white py-8">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <p className="text-center text-xs uppercase tracking-[0.2em] text-black/40">
            Trusted by VVIP guests, corporate travel partners & international visitors
          </p>
        </div>
      </section>

      {/* Fleet preview — 10 category tiles (5x2 on desktop), each clickable
          through to the relevant fleet page pre-filtered to that body type,
          or straight to a specific vehicle/filter for the spotlight tiles. */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <Reveal>
            <div className="flex items-end justify-between">
              <h2 className="font-heading text-3xl text-black">Our Luxury Chauffeur Fleet</h2>
              <Button to="/fleet/luxury" variant="secondary" className="hidden sm:inline-flex">
                View All Fleet
              </Button>
            </div>
          </Reveal>
          {/* Clean "product shot" card style — cutout car icons on a plain
              white backdrop, with just a small breathing-room gap on every
              side of the image inside the tile so the car itself reads
              bigger rather than getting lost in whitespace. */}
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {HOME_FLEET_CATEGORIES.map((c, i) => (
              <Reveal key={c.label} delay={i * 100}>
                <Link
                  to={c.href}
                  className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/[0.06] transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
                >
                  <div className="aspect-[768/357] overflow-hidden bg-white p-1.5">
                    <img loading="lazy" decoding="async"
                      src={c.image}
                      alt={c.label}
                      width="800"
                      height="500"
                      className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="flex items-center justify-between border-t border-black/5 p-5">
                    <h3 className="font-heading text-lg text-black">{c.label}</h3>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/5 text-black transition-colors group-hover:bg-brand-gold group-hover:text-brand-black">
                      <ArrowRight size={15} />
                    </span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Feature highlights — full-bleed moody background image (rather than
          a flat dark fill) with glass-style cards for a more editorial,
          less "plain corporate" feel. */}
      <section className="relative overflow-hidden bg-brand-black py-20 text-white">
        <img loading="lazy" decoding="async"
          src={IMAGES.heroAlt}
          alt="Luxury chauffeur car on a city street at dusk"
          width="1800"
          height="1200"
          className="absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-brand-black via-brand-black/95 to-brand-black" />

        <div className="relative mx-auto max-w-7xl px-4 md:px-8">
          <Reveal>
            <p className="text-sm uppercase tracking-[0.25em] text-brand-gold">The BlackStone Standard</p>
            <h2 className="mt-3 font-heading text-3xl text-white md:text-4xl">Why Choose BlackStone</h2>
            <p className="mt-3 max-w-xl text-white/60">
              What sets every BlackStone ride apart, from the first booking to the final drop-off.
            </p>
          </Reveal>
          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-3">
            {features.map((f, i) => (
              <Reveal key={f.title} variant="scale" delay={i * 100}>
                <div className="group h-full rounded-2xl border border-white/10 bg-white/[0.03] p-8 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-brand-gold/40 hover:bg-white/[0.06]">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-gold/10 text-brand-gold transition-colors duration-300 group-hover:bg-brand-gold group-hover:text-brand-black">
                    <f.icon size={22} />
                  </span>
                  <h3 className="mt-6 font-heading text-lg text-white">{f.title}</h3>
                  <p className="mt-2 text-sm text-white/60">{f.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Services — light tint background (not plain white) so it reads as
          its own section rather than blending into the white Wedding Hire
          strip directly below it. */}
      <section className="bg-black/[0.02] py-16">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <Reveal>
            <div className="flex items-end justify-between">
              <h2 className="font-heading text-3xl text-black">Our Chauffeur Services</h2>
              <Button to="/services" variant="secondary" className="hidden sm:inline-flex">
                See All Services
              </Button>
            </div>
          </Reveal>
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-4">
            {services.map((s, i) => (
              <Reveal key={s.title} delay={i * 80}>
                {/* Tall enough (aspect-[3/4]) that the hover-expanded gradient
                    has room to cover the whole image without ever clipping
                    the description. */}
                <div className="group relative aspect-[3/4] overflow-hidden rounded-2xl">
                  <img loading="lazy" decoding="async"
                    src={s.image}
                    alt={s.title}
                    width="800"
                    height="600"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {/* Gradient sits as a short strip at rest (just enough for
                      the title to read), then grows to cover the full card
                      on hover so the description has a legible backdrop. */}
                  <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/90 via-black/50 to-transparent transition-all duration-500 ease-out group-hover:h-full group-hover:via-black/70" />
                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <h3 className="font-heading text-lg text-white transition-transform duration-500 ease-out group-hover:-translate-y-1">
                      {s.title}
                    </h3>
                    <p className="mt-0 max-h-0 overflow-hidden text-sm text-white/80 opacity-0 transition-all duration-500 ease-out group-hover:mt-2 group-hover:max-h-32 group-hover:opacity-100">
                      {s.desc}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Special Occasions — horizontal strips */}
      <Reveal variant="left">
        <OccasionStrip
          eyebrow="Special Occasions"
          title="Wedding Car Hire in New Zealand"
          paragraphs={[
            "Make your special day even more memorable with our luxury wedding car hire service. Arrive in elegance and style with our impeccably presented fleet and professional chauffeurs dedicated to making your day perfect.",
            'We offer tailored wedding packages to suit your needs, ensuring every detail is perfect from pickup to reception venue.',
          ]}
          image={IMAGES.services.wedding}
          cta={{ label: 'Enquire Now', to: '/contact' }}
        />
      </Reveal>

      <Reveal variant="right">
        <OccasionStrip
          eyebrow="Events"
          title="School Ball & Special Events"
          paragraphs={[
            'Arrive in style at your school ball or special event. We provide safe, reliable, and luxurious transportation for students and groups — making your night one to remember.',
            'Our experienced chauffeurs ensure you get there and back safely, so you can focus on enjoying your special night in absolute style and comfort.',
          ]}
          image={IMAGES.services.special}
          cta={{ label: 'Book Your Night', to: '/booking' }}
          reverse
          dark
        />
      </Reveal>

      {/* About-the-service text — gives the page real, keyword-relevant
          content for search engines, with internal links to the key pages. */}
      <section className="bg-white py-16">
        <div className="mx-auto max-w-4xl px-4 md:px-8">
          <Reveal variant="fade">
            <h2 className="font-heading text-3xl text-black">{HOME_SEO_TEXT.heading}</h2>
            <div className="mt-6 space-y-4 text-black/70">
              {HOME_SEO_TEXT.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
            <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <Link to="/services/airport-transfers" className="text-brand-gold hover:underline">Airport transfers</Link>
              <Link to="/services/corporate-travel" className="text-brand-gold hover:underline">Corporate travel</Link>
              <Link to="/services/weddings" className="text-brand-gold hover:underline">Wedding cars</Link>
              <Link to="/tour" className="text-brand-gold hover:underline">Private tours</Link>
              <Link to="/locations/auckland" className="text-brand-gold hover:underline">Auckland chauffeur</Link>
              <Link to="/locations" className="text-brand-gold hover:underline">All locations</Link>
            </p>
          </Reveal>
        </div>
      </section>

      {/* Testimonials */}
      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="font-heading text-3xl text-black">What Our Clients Say</h2>
              <div className="flex flex-wrap items-center gap-4">
                {googleReviews && (
                  <a
                    href={googleReviews.placeUrl || 'https://www.google.com/maps'}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-sm text-black/60 hover:text-brand-gold"
                  >
                    <Star size={14} className="text-brand-gold" fill="currentColor" strokeWidth={0} />
                    {googleReviews.rating} · {googleReviews.totalReviews} Google reviews
                  </a>
                )}
                {/* Works via the Place ID alone (no API key needed), so this
                    can go live regardless of whether GOOGLE_PLACES_API_KEY
                    has been set on the server yet. */}
                <a
                  href={GOOGLE_REVIEW_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-sm font-medium text-brand-gold hover:underline"
                >
                  Leave us a Google review →
                </a>
              </div>
            </div>
          </Reveal>
          <div
            className={`mt-8 grid grid-cols-1 gap-6 ${
              googleReviews || testimonials.length >= 3 ? 'sm:grid-cols-3' : 'mx-auto max-w-4xl sm:grid-cols-2'
            }`}
          >
            {(googleReviews ? googleReviews.reviews.slice(0, 3) : testimonials).map((t, i) =>
              googleReviews ? (
                <Reveal key={`${t.author}-${t.time}`} delay={i * 100}>
                  <TestimonialCard
                    name={t.author}
                    role={t.relativeTime}
                    quote={t.text}
                    avatar={t.avatar}
                  />
                </Reveal>
              ) : (
                <Reveal key={t.name} delay={i * 100}>
                  <TestimonialCard {...t} />
                </Reveal>
              ),
            )}
          </div>
        </div>
      </section>

      {/* FAQ — full-bleed background photo: a real BlackStone chauffeur
          greeting guests beside the fleet (from the gallery, not a stock
          car shot), at a literal 50% opacity blended into a solid black
          section background — rather than a separate dark overlay div on
          top of a full-opacity image — so the image itself genuinely reads
          as half-strength, with a frosted glass card holding the accordion
          so it stays legible without needing a dark-mode variant of
          FaqAccordion itself. */}
      <section className="relative overflow-hidden bg-brand-black py-20">
        <img loading="lazy" decoding="async"
          src={IMAGES.gallery[3]}
          alt="BlackStone Chauffeur guests arriving in a luxury vehicle"
          width="1600"
          height="1200"
          className="absolute inset-0 h-full w-full object-cover opacity-50"
        />

        <div className="relative mx-auto max-w-3xl px-4 md:px-8">
          <Reveal variant="fade">
            <p className="text-center text-sm uppercase tracking-[0.25em] text-brand-gold">Got Questions?</p>
            <h2 className="mt-3 text-center font-heading text-3xl text-white">Frequently Asked Questions</h2>
            <div className="mt-8 rounded-2xl bg-white/95 p-6 shadow-xl backdrop-blur-sm md:p-8">
              <FaqAccordion items={faqs} />
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  )
}
