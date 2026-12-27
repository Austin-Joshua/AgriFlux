import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as environmentalController from '../controllers/environmental-data.controller';
import { auth, requireRole } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

const publicUpstreamLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 500,
  message: {
    success: false,
    message: 'Too many requests to live environmental data. Please try again shortly.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Public / Authenticated Read Endpoints
 * Delivers canonical variable registry, historical weather, Sentinel-2 NDVI,
 * verified soil profiles, and official DES crop production statistics.
 */
router.get('/registry', environmentalController.getEnvironmentalRegistry);
router.get('/weather', environmentalController.getHistoricalWeather);
router.get('/weather/live', publicUpstreamLimiter, environmentalController.getLiveWeatherForecast);
router.get('/market/prices', publicUpstreamLimiter, environmentalController.getMarketPrices);
router.get('/satellite/ndvi', auth, environmentalController.getSatelliteNDVI);
router.get('/satellite/stac/status', auth, environmentalController.getCopernicusStacStatus);
router.post('/satellite/stac/search', auth, environmentalController.searchCopernicusScenes);
router.post('/satellite/ndvi/process', auth, environmentalController.processFieldSatelliteNdvi);
router.get('/soil', environmentalController.getSoilProfile);
router.get('/crop-statistics', environmentalController.getCropStatistics);

/**
 * Protected Administrative & Agronomist Ingestion Endpoints
 */
router.post(
  '/ingest/weather',
  auth,
  requireRole('admin'),
  environmentalController.triggerWeatherIngestion
);

router.post(
  '/ingest/satellite',
  auth,
  requireRole('admin'),
  environmentalController.ingestSatelliteData
);

router.post(
  '/soil/ingest',
  auth,
  requireRole('farmer', 'agronomist', 'admin'),
  environmentalController.ingestSoilData
);

router.post(
  '/crop-statistics/ingest',
  auth,
  requireRole('admin'),
  environmentalController.ingestCropStatistics
);

export default router;
