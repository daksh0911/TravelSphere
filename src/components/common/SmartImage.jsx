import { useState, useRef, useEffect } from 'react';
import './SmartImage.css';

const FALLBACK_IMAGE = '/travel-image-placeholder.svg';

export default function SmartImage({ src, alt, className = '', priority = false, fallback = FALLBACK_IMAGE, onError, ...props }) {
  const imgRef = useRef(null);
  const requestedSrc = src || fallback || FALLBACK_IMAGE;
  const [failedSrc, setFailedSrc] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const imgSrc = failedSrc === requestedSrc ? fallback : requestedSrc;

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setIsLoaded(true);
    }
  }, [imgSrc]);

  const handleError = (event) => {
    onError?.(event);
    setIsLoaded(true);
    if (requestedSrc !== FALLBACK_IMAGE) setFailedSrc(requestedSrc);
  };

  return (
    <img
      ref={imgRef}
      src={imgSrc}
      alt={alt || 'TravelSphere image placeholder'}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      className={`smart-image ${isLoaded ? 'loaded' : 'loading'} ${className}`}
      onLoad={() => setIsLoaded(true)}
      onError={handleError}
      {...props}
    />
  );
}
