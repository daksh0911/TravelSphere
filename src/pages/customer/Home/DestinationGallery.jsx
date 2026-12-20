import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import SmartImage from '../../../components/common/SmartImage';
import './DestinationGallery.css';

const padIndex = (index) => String(index + 1).padStart(2, '0');

export default function DestinationGallery({ destinations }) {
  const viewportRef = useRef(null);
  const scrollRafRef = useRef(null);
  const programmaticTimerRef = useRef(null);
  const programmaticTargetRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  const getSlideMetrics = (viewport) => {
    const slides = viewport.querySelectorAll('.destination-slide');
    if (slides.length >= 2) {
      const step = slides[1].offsetLeft - slides[0].offsetLeft;
      return { step: step > 0 ? step : viewport.clientWidth * 0.75, maxScroll: Math.max(0, viewport.scrollWidth - viewport.clientWidth) };
    }
    return { step: viewport.clientWidth * 0.75 || 400, maxScroll: Math.max(0, viewport.scrollWidth - viewport.clientWidth) };
  };

  const handleScroll = () => {
    if (scrollRafRef.current) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const viewport = viewportRef.current;
      if (!viewport) return;
      const { step, maxScroll } = getSlideMetrics(viewport);
      const scrollLeft = viewport.scrollLeft;

      // Ignore intermediate smooth-scroll positions until the programmatic slide settles
      if (programmaticTargetRef.current !== null) {
        const { index: targetIndex, left: targetLeft } = programmaticTargetRef.current;
        if (Math.abs(scrollLeft - targetLeft) <= 8) {
          programmaticTargetRef.current = null;
          if (programmaticTimerRef.current) {
            clearTimeout(programmaticTimerRef.current);
            programmaticTimerRef.current = null;
          }
          setActiveIndex(prev => (prev === targetIndex ? prev : targetIndex));
        }
        return;
      }

      const newIndex = (maxScroll > 0 && scrollLeft >= maxScroll - 4)
        ? destinations.length - 1
        : Math.min(destinations.length - 1, Math.max(0, Math.round(scrollLeft / step)));
      setActiveIndex(prev => (prev === newIndex ? prev : newIndex));
    });
  };

  const scrollToIndex = (nextIndex) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const clamped = Math.min(destinations.length - 1, Math.max(0, nextIndex));
    const { step, maxScroll } = getSlideMetrics(viewport);
    const targetLeft = clamped === destinations.length - 1 ? maxScroll : Math.min(maxScroll, clamped * step);
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    programmaticTargetRef.current = { index: clamped, left: targetLeft };
    programmaticTimerRef.current = setTimeout(() => {
      programmaticTargetRef.current = null;
      programmaticTimerRef.current = null;
    }, 850);
    setActiveIndex(clamped);
    viewport.scrollTo({ left: targetLeft, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  const scrollPrev = () => scrollToIndex(activeIndex - 1);
  const scrollNext = () => scrollToIndex(activeIndex + 1);

  useEffect(() => () => {
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
  }, []);

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (activeIndex < destinations.length - 1) scrollNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (activeIndex > 0) scrollPrev();
    } else if (event.key === 'Home') {
      event.preventDefault();
      scrollToIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      scrollToIndex(destinations.length - 1);
    }
  };

  const handlePointerMove = (event) => {
    if (event.pointerType !== 'mouse' || prefersReducedMotion) return;
    const card = event.currentTarget;
    const cursor = card.querySelector('.destination-view-cursor');
    if (!cursor) return;
    const bounds = card.getBoundingClientRect();
    cursor.style.left = `${event.clientX - bounds.left}px`;
    cursor.style.top = `${event.clientY - bounds.top}px`;
  };

  return (
    <div className={`destination-gallery ${prefersReducedMotion ? 'motion-reduced' : ''}`}>
      <div className="destination-gallery-meta" aria-live="polite">
        <span className="destination-gallery-count">
          {prefersReducedMotion ? (
            padIndex(activeIndex)
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={activeIndex}
                initial={{ opacity: 0, y: 7 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.22 }}
              >
                {padIndex(activeIndex)}
              </motion.span>
            </AnimatePresence>
          )}
          <span className="destination-gallery-count-divider">/</span>
          {String(destinations.length).padStart(2, '0')}
        </span>

        <div className="destination-gallery-controls">
          <button
            type="button"
            className="gallery-nav-btn"
            onClick={scrollPrev}
            aria-label="Previous destination"
            disabled={activeIndex === 0}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="gallery-nav-btn"
            onClick={scrollNext}
            aria-label="Next destination"
            disabled={activeIndex === destinations.length - 1}
          >
            <ChevronRight size={16} />
          </button>
          <span className="destination-gallery-instruction">Swipe or click to explore <span aria-hidden="true">→</span></span>
        </div>
      </div>

      <div
        className="destination-gallery-viewport"
        ref={viewportRef}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        role="region"
        aria-label="Featured destinations. Scroll horizontally or use left and right arrow keys to browse."
        tabIndex={0}
      >
        <div className="destination-gallery-track">
          {destinations.map((destination, index) => (
            <Link
              key={destination.id}
              className="destination-slide"
              to={`/destinations/${destination.id}`}
              onPointerMove={handlePointerMove}
              onPointerEnter={(event) => event.currentTarget.classList.add('pointer-inside')}
              onPointerLeave={(event) => event.currentTarget.classList.remove('pointer-inside')}
            >
              <div className="destination-slide-image">
                <SmartImage
                  src={destination.image}
                  alt={destination.name}
                  priority={index === 0}
                  sizes="(max-width: 620px) 86vw, (max-width: 960px) 74vw, 78vw"
                />
              </div>
              <div className="destination-slide-shade" />
              <span className="destination-slide-index">{padIndex(index + 0)} <i>/</i> {String(destinations.length).padStart(2, '0')}</span>
              <div className="destination-slide-copy">
                <span>{destination.region}</span>
                <h3>{destination.name}</h3>
                <p>{destination.meta}</p>
                <strong>Discover this place <span aria-hidden="true">↗</span></strong>
              </div>
              <span className="destination-view-cursor" aria-hidden="true">View</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="destination-gallery-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${(activeIndex + 1) / destinations.length})` }} />
      </div>
    </div>
  );
}
