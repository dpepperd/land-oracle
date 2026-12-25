import { useControl, ControlPosition } from 'react-map-gl/mapbox';
import MapboxGeocoder from '@mapbox/mapbox-gl-geocoder';
import '@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css';
import { useEffect } from 'react';

type GeocoderControlProps = {
  mapboxAccessToken: string;
  position: ControlPosition;
  marker?: boolean;
  /** [west, south, east, north]: the search only returns places inside this box. */
  bbox?: [number, number, number, number];
};

export default function GeocoderControl(props: GeocoderControlProps) {
  const geocoder = useControl<MapboxGeocoder>(
    () => new MapboxGeocoder({
      accessToken: props.mapboxAccessToken,
      mapboxgl: require('mapbox-gl'),
      marker: props.marker ?? false,
      countries: 'us',
      ...(props.bbox ? { bbox: props.bbox } : {}),
      placeholder: 'Jump map to a city or address',
      flyTo: {
        duration: 2000,
        zoom: 17,
      }
    }),
    { position: props.position }
  );

  // The same search box stays on the map when the state changes; only the area it searches in is updated.
  // (Re-creating the box on every state switch could leave a second copy on the map.)
  useEffect(() => {
    geocoder.setBbox(props.bbox as any);
  }, [geocoder, props.bbox]);

  return null;
}
