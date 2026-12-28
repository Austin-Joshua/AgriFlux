/**
 * AgriFlux Master Automated Test Runner
 * Executes all test suites:
 * 1. Authentication & RBAC (auth.test.ts)
 * 2. IoT Telemetry Validation & Persistence (iot.test.ts)
 * 3. Field Intelligence Engine & Closed-Loop Outcomes (field-intelligence.test.ts)
 * 4. AI & Agronomic Calculation Services (ai.test.ts)
 */
import { runAuthTests } from './auth.test';
import { runIoTTests } from './iot.test';
import { runFieldIntelligenceTests } from './field-intelligence.test';
import { runAITests } from './ai.test';
import { runWeatherIngestionTests } from './weather-ingestion.test';
import { runSatelliteProcessingTests } from './satellite-processing.test';
import { runSoilDataTests } from './soil-data.test';
import { runCropStatisticsTests } from './crop-statistics.test';
import { runActuatorStateMachineTests } from './actuator-state-machine.test';
import { runFieldIntelligenceIntegrationTests } from './field-intelligence-integration.test';
import { runBlockchainTests } from './blockchain.test';
import { runDecisionEngineRemediationTests } from './decision-engine-remediation.test';
import { runQuantexRemediationTests } from './quantex-remediation-audit.test';
import { runQuantexE2EWorkflowTests } from './quantex-e2e-workflow.test';
import { runDemoSeedingSecurityTests } from './demo-seeding-security.test';
import { runStaleTelemetrySafetyTests } from './stale-telemetry-safety.test';
import { runMilestone2DomainIoTTests } from './milestone2-domain-iot.test';
import { runMilestone3AssistantTests } from './milestone3-assistant.test';
import { runMilestone4CredibilityTests } from './milestone4-credibility.test';
import { runMilestone5DiseaseHardeningTests } from './milestone5-disease-hardening.test';
import { runMilestone6CopernicusStacTests } from './milestone6-copernicus-stac.test';
import { runMilestone7MarketAndRagTests } from './milestone7-market-and-rag.test';
import { runMilestone8CdseStatisticsTests } from './milestone8-cdse-statistics.test';
import { runSprintEFarmManagementTests } from './sprint-e-farm-management.test';
import { runSprintFDashboardAlertsTests } from './sprint-f-dashboard-alerts.test';
import { runSprintGPredictiveIntelligenceTests } from './sprint-g-predictive-intelligence.test';
import { runSprintHValidationReadinessTests } from './sprint-h-validation-readiness.test';
import { runSprintIDiseaseDiagnosisTests } from './sprint-i-disease-diagnosis.test';
import { runSprintI2QaIsolationTests } from './sprint-i2-qa-isolation.test';
import { runSprintJAdvisoryReportsTests } from './sprint-j-advisory-reports.test';
import { runSprintKFarmOperationsTests } from './sprint-k-farm-operations.test';
import { runSprintLMFinanceKnowledgeTests } from './sprint-lm-finance-knowledge.test';
import { runSprintNMarketplaceEquipmentTests } from './sprint-n-marketplace-equipment.test';
import { runSprintOSchedulerTests } from './sprint-o-scheduler.test';
import { runItem1PumpOwnershipTests } from './item1-pump-ownership.test';
import { runItem2DataIsolationTests } from './item2-data-isolation.test';
import { runItem3OtpRemovedTests } from './item3-otp-removed.test';
import { runItem4DemoAccountsTests } from './item4-demo-accounts.test';
import { runPhase1BrokenFlowsTests } from './phase1-broken-flows.test';
import { runPhase2TruthTests } from './phase2-truth.test';
import { runPhase3LoginDemoCorsTests } from './phase3-login-demo-cors.test';
import { runPhase4UsabilityTests } from './phase4-usability.test';
import { runAuditSecurityFixesTests } from './audit-security-fixes.test';
import { runFullAuditHardeningTests } from './full-audit-hardening.test';
import { runFinalAuditHardeningTests } from './final-audit-hardening.test';
import { runProxyMlHardeningTests } from './proxy-ml-hardening.test';
import { runAuditSecuritySuite47Tests } from './audit-security-suite47.test';
import { runSecurityHardeningSuite48Tests } from './security-hardening-suite48.test';
import { runSmokeSocketSoilTests } from './smoke-socket-soil.test';
import { runPhase1KnownGapsTests } from './phase1-known-gaps.test';
import { runPhase2DbSecurityTests } from './phase2-db-security.test';
import { runPhase4SatelliteWeatherTests } from './phase4-satellite-weather.test';
import { runPhase5IoTSafetyTests } from './phase5-iot-safety.test';
import { env } from '../config/env';

async function main() {
  // Deterministic non-personal owner admin email for local/CI tests when env var is unset
  if (!env.OWNER_ADMIN_EMAIL && !process.env.OWNER_ADMIN_EMAIL) {
    (env as any).OWNER_ADMIN_EMAIL = 'owner-admin-test@example.com';
    process.env.OWNER_ADMIN_EMAIL = 'owner-admin-test@example.com';
  }
  console.log('================================================================');
  console.log('       AGRIFLUX FULL-STACK AUTOMATED TEST SUITE EXECUTION       ');
  console.log('================================================================');
  console.log(`Timestamp: ${new Date().toISOString()}`);
  console.log(`Environment: Node ${process.version}`);
  console.log('----------------------------------------------------------------\n');

  let totalTests = 0;
  let totalPassed = 0;
  let totalFailed = 0;

  const suites = [
    { name: 'Suite 1: Authentication, Token Integrity & RBAC Middleware', runner: runAuthTests },
    { name: 'Suite 2: IoT Telemetry Ingestion, Validation & Buffering', runner: runIoTTests },
    {
      name: 'Suite 3: Field Intelligence Engine & Closed-Loop Decisions',
      runner: runFieldIntelligenceTests,
    },
    { name: 'Suite 4: AI & Agronomic Prediction Services', runner: runAITests },
    {
      name: 'Suite 5: Historical Weather CSV Ingestion & Idempotency',
      runner: runWeatherIngestionTests,
    },
    {
      name: 'Suite 6: Sentinel-2 L2A Satellite NDVI Processing & Quality Filters',
      runner: runSatelliteProcessingTests,
    },
    {
      name: 'Suite 7: Soil Health Card & Laboratory Chemistry Ingestion',
      runner: runSoilDataTests,
    },
    {
      name: 'Suite 8: Directorate of Economics & Statistics (DES) APY Ingestion',
      runner: runCropStatisticsTests,
    },
    {
      name: 'Suite 9: IoT Actuator State Machine & Acknowledgement Protocol',
      runner: runActuatorStateMachineTests,
    },
    {
      name: 'Suite 10: Field Intelligence Multi-Source Environmental Integration',
      runner: runFieldIntelligenceIntegrationTests,
    },
    {
      name: 'Suite 11: Cryptographic Audit Ledger & Chain Integrity Verification',
      runner: runBlockchainTests,
    },
    {
      name: 'Suite 12: Decision Engine Defect Remediation & Verification Suite',
      runner: runDecisionEngineRemediationTests,
    },
    {
      name: 'Suite 13: Quantex Master Audit & Defect Remediation Verification',
      runner: runQuantexRemediationTests,
    },
    {
      name: 'Suite 14: Quantex Closed-Loop End-to-End Workflow Verification',
      runner: runQuantexE2EWorkflowTests,
    },
    {
      name: 'Suite 15: Demo Account Seeding Security & Secret Validation',
      runner: runDemoSeedingSecurityTests,
    },
    {
      name: 'Suite 16: Stale Telemetry Gating, Actuator Safety Interlock & Tenant Isolation',
      runner: runStaleTelemetrySafetyTests,
    },
    {
      name: 'Suite 17: Milestone 2 — Farm/Field/Device Persistence, Per-Device Auth & Retention',
      runner: runMilestone2DomainIoTTests,
    },
    {
      name: 'Suite 18: Milestone 3 — Multilingual AI Assistant, RAG, Tools & Safety',
      runner: runMilestone3AssistantTests,
    },
    {
      name: 'Suite 19: Phase 6–8 Credibility — Live Open-Meteo Validation & Honest Market Data',
      runner: runMilestone4CredibilityTests,
    },
    {
      name: 'Suite 20: Phase 4 Disease Intelligence — Upload Limit, Field Auth, Persistence & Timeout',
      runner: runMilestone5DiseaseHardeningTests,
    },
    {
      name: 'Suite 21: Copernicus STAC — GeoJSON Validation, Sentinel-2C, Caching & Ownership',
      runner: runMilestone6CopernicusStacTests,
    },
    {
      name: 'Suite 22: Sprint C — Market Providers (AGMARKNET/CEDA) & RAG Keyword Precision',
      runner: runMilestone7MarketAndRagTests,
    },
    {
      name: 'Suite 23: Sprint D — CDSE OAuth2 & Sentinel Hub Statistical API NDVI',
      runner: runMilestone8CdseStatisticsTests,
    },
    {
      name: 'Suite 24: Sprint E — India Locations, Field Geometry & Sprint D Compatibility',
      runner: runSprintEFarmManagementTests,
    },
    {
      name: 'Suite 25: Sprint F — Unified Dashboard & Evidence-Backed Smart Alerts',
      runner: runSprintFDashboardAlertsTests,
    },
    {
      name: 'Suite 26: Sprint G — Predictive Agricultural Intelligence & Readiness Gates',
      runner: runSprintGPredictiveIntelligenceTests,
    },
    {
      name: 'Suite 27: Sprint H — Real-World Data Validation & Readiness Gates',
      runner: runSprintHValidationReadinessTests,
    },
    {
      name: 'Suite 28: Sprint I — Crop Disease Diagnosis & Farmer Advisory',
      runner: runSprintIDiseaseDiagnosisTests,
    },
    {
      name: 'Suite 29: Sprint I.2 — QA Assessment Isolation & Data Integrity',
      runner: runSprintI2QaIsolationTests,
    },
    {
      name: 'Suite 30: Sprint J — Farmer Advisory Reports & PDF Generation',
      runner: runSprintJAdvisoryReportsTests,
    },
    {
      name: 'Suite 31: Sprint K — Farm Operations & Cultivation Management',
      runner: runSprintKFarmOperationsTests,
    },
    {
      name: 'Suite 32: Sprint L & M — Finance, Inventory & Knowledge Centre',
      runner: runSprintLMFinanceKnowledgeTests,
    },
    {
      name: 'Suite 33: Sprint N — Real Marketplace & Equipment Rental Platform',
      runner: runSprintNMarketplaceEquipmentTests,
    },
    {
      name: 'Suite 34: Sprint O — Automated Scheduler & Smart Notification System',
      runner: runSprintOSchedulerTests,
    },
    {
      name: 'Suite 35: Security Item 1 — Pump Ownership & Device-Field Binding',
      runner: runItem1PumpOwnershipTests,
    },
    {
      name: 'Suite 36: Security Item 2 — IoT Data Isolation & Assigned Agronomist Access',
      runner: runItem2DataIsolationTests,
    },
    {
      name: 'Suite 37: Security Item 3 — Complete OTP Removal',
      runner: runItem3OtpRemovedTests,
    },
    {
      name: 'Suite 38: Security Item 4 — Server-Side Demo Account Restrictions',
      runner: runItem4DemoAccountsTests,
    },
    {
      name: 'Suite 39: Phase 1 — Broken Flows (useIoT, ForgotPassword, Onboarding, AgronomistDashboard)',
      runner: runPhase1BrokenFlowsTests,
    },
    {
      name: 'Suite 40: Phase 2 — Truthfulness (No Fake Data, Assumptions, Honest README)',
      runner: runPhase2TruthTests,
    },
    {
      name: 'Suite 41: Phase 3 — Empty Login, Demo Mode, Default Admin Block & Strict CORS',
      runner: runPhase3LoginDemoCorsTests,
    },
    {
      name: 'Suite 42: Phase 4 — Farmer Usability (i18n Parity, 360px Touch Targets, Menu Hygiene)',
      runner: runPhase4UsabilityTests,
    },
    {
      name: 'Suite 43: Dec 27 Audit — Account Takeover, Token Revocation, Agronomist Scope & Yield Formula',
      runner: runAuditSecurityFixesTests,
    },
    {
      name: 'Suite 44: Full Audit Hardening — Certificates, ReDoS Escaping, Demo Admin, CSP & Device Modal',
      runner: runFullAuditHardeningTests,
    },
    {
      name: 'Suite 45: Final Audit Hardening — CSRF Origin Guard, Reset Lockout, Unified Simulator & CSP Cleanliness',
      runner: runFinalAuditHardeningTests,
    },
    {
      name: 'Suite 46: Proxy & ML Hardening — Same-Origin Vercel /api Proxy, SameSite=Lax, 55s ML Timeout, Rate Limits & Magic Bytes',
      runner: runProxyMlHardeningTests,
    },
    {
      name: 'Suite 47: Deep Security & Access Control — /blockchain/verify, farm isRealAdmin, trust proxy=2, deviceOnlyAuth & Safe 500s',
      runner: runAuditSecuritySuite47Tests,
    },
    {
      name: 'Suite 48: PR Security Hardening — soil/ingest ownership, random Google password + migration, agronomist booking & generic prod 500s',
      runner: runSecurityHardeningSuite48Tests,
    },
    {
      name: 'Suite 49: Single-Field Pump Auto-Select, Reviewer DB Name, Socket-Only Token, Soil Proximity & Safe Errors',
      runner: runSmokeSocketSoilTests,
    },
    {
      name: 'Suite 50: Phase 1 Known Gaps — Socket Retry, Minimal Public Health, Env OWNER_ADMIN_EMAIL & Report Hygiene',
      runner: runPhase1KnownGapsTests,
    },
    {
      name: 'Suite 51: Phase 2 DB & Security — Soil Index Migration, Google Password Script & 16-Point Security Audit',
      runner: runPhase2DbSecurityTests,
    },
    {
      name: 'Suite 52: Phase 4 Satellite & Weather — Valid Pixel Math, Token 401 Retry, Idempotent Persistence & Error Mapping',
      runner: runPhase4SatelliteWeatherTests,
    },
    {
      name: 'Suite 53: Phase 5 IoT & Irrigation Safety — Strict Boolean controlPump, Watchdog, TLS & ACK Invariants',
      runner: runPhase5IoTSafetyTests,
    },
  ];

  for (const suite of suites) {
    console.log(`▶ Running ${suite.name}...`);
    const results = await suite.runner();
    for (const r of results) {
      totalTests++;
      if (r.passed) {
        totalPassed++;
        console.log(`  ✔ [PASS] ${r.name}`);
      } else {
        totalFailed++;
        console.error(`  ✖ [FAIL] ${r.name}`);
        if (r.error) {
          console.error(`     Error: ${r.error}`);
        }
      }
    }
    console.log('');
  }

  console.log('================================================================');
  console.log('                        TEST RUN SUMMARY                        ');
  console.log('================================================================');
  console.log(`Total Test Suites: ${suites.length}`);
  console.log(`Total Tests Run:   ${totalTests}`);
  console.log(`Passed Tests:      ${totalPassed}`);
  console.log(`Failed Tests:      ${totalFailed}`);
  console.log(`Success Rate:      ${((totalPassed / totalTests) * 100).toFixed(1)}%`);
  console.log('================================================================');

  if (totalFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
