export class AIService {
  static async predictYield(data: any) {
    const crop = data.cropType || 'Rice';
    const baseYields: Record<string, number> = {
      Rice: 4500,
      Wheat: 3800,
      Maize: 5000,
      Corn: 5000,
      Sugarcane: 70000,
      Cotton: 2200,
      Soybean: 3100,
      Millet: 1800,
      Barley: 3200,
      Sorghum: 2200,
      Groundnut: 2000,
    };
    const base = baseYields[crop] || 3000;

    // Defensive input bounds clamping (prevents negative yields and NaN propagation)
    const rawN = Number(data.nitrogen);
    const rawP = Number(data.phosphorus);
    const rawK = Number(data.potassium);
    const rawPh = Number(data.soilPh);
    const rawRain = Number(data.rainfall);
    const rawTemp = Number(data.temperature);
    const rawHum = Number(data.humidity);
    const rawFert = Number(data.fertilizerUsed);
    const rawHist = Number(data.historicalYield);

    const n = Math.max(0, Math.min(300, isNaN(rawN) ? 60 : rawN));
    const p = Math.max(0, Math.min(200, isNaN(rawP) ? 40 : rawP));
    const k = Math.max(0, Math.min(250, isNaN(rawK) ? 50 : rawK));
    const ph = Math.max(3.0, Math.min(10.0, isNaN(rawPh) ? 6.5 : rawPh));
    const hasWeather = !isNaN(rawRain) || !isNaN(rawTemp) || !isNaN(rawHum);
    const rainfall = isNaN(rawRain) ? 800 : Math.max(0, Math.min(5000, rawRain));
    const temperature = isNaN(rawTemp) ? 26 : Math.max(-10, Math.min(55, rawTemp));
    const humidity = isNaN(rawHum) ? 65 : Math.max(0, Math.min(100, rawHum));
    const hasFertilizer = data.fertilizerUsed !== undefined && !isNaN(rawFert);
    const fertilizerUsed = hasFertilizer ? Math.max(0, Math.min(1000, rawFert)) : 150;

    // Soil pH impact (IRRI & FAO guidelines)
    let phMultiplier = 1.0;
    if (ph < 5.5 || ph > 7.8) {
      phMultiplier = 0.82; // 18% yield loss under suboptimal acidity/alkalinity
    } else if (ph < 6.0 || ph > 7.2) {
      phMultiplier = 0.93;
    }

    // NPK satisfaction index (Optimal: N=80, P=45, K=60)
    const nIndex = Math.min(n / 80, 1.2);
    const pIndex = Math.min(p / 45, 1.2);
    const kIndex = Math.min(k / 60, 1.2);
    const npkMultiplier = (nIndex + pIndex + kIndex) / 3;

    // Optional weather adjustment when rainfall/temperature/humidity are supplied
    const rainMultiplier = hasWeather
      ? rainfall >= 600 && rainfall <= 1200
        ? 1.08
        : rainfall < 300
          ? 0.72
          : 0.95
      : 1.0;
    const tempMultiplier = hasWeather
      ? temperature >= 20 && temperature <= 32
        ? 1.05
        : temperature < 15 || temperature > 38
          ? 0.72
          : 0.95
      : 1.0;
    const humMultiplier = hasWeather ? (humidity > 85 ? 0.88 : humidity < 40 ? 0.92 : 1.0) : 1.0;

    const fertMultiplier = hasFertilizer
      ? fertilizerUsed > 200
        ? 1.08
        : fertilizerUsed < 50
          ? 0.88
          : 1.0
      : 1.0;

    const predicted = Math.max(
      0,
      Math.round(
        base *
          phMultiplier *
          Math.max(0.1, npkMultiplier) *
          rainMultiplier *
          tempMultiplier *
          humMultiplier *
          fertMultiplier
      )
    );
    const historicalBaseline = !isNaN(rawHist) && rawHist > 0 ? rawHist : base;
    const improvement = (((predicted - historicalBaseline) / historicalBaseline) * 100).toFixed(1);
    const risk =
      predicted < historicalBaseline * 0.85
        ? 'High'
        : predicted < historicalBaseline * 0.95
          ? 'Medium'
          : 'Low';

    const suggestions: string[] = [];
    if (n < 60) suggestions.push('Replenish Nitrogen via Urea or organic compost.');
    if (p < 35) suggestions.push('Apply Single Superphosphate (SSP) to improve root development.');
    if (k < 45) suggestions.push('Incorporate Muriate of Potash (MOP) or organic wood ash.');
    if (ph < 5.8)
      suggestions.push('Apply agricultural lime (calcium carbonate) to neutralize soil acidity.');
    if (ph > 7.6)
      suggestions.push('Apply elemental sulfur or organic mulch to reduce alkaline pH.');
    if (hasWeather && rainfall < 300)
      suggestions.push('Low rainfall expected — plan supplemental irrigation carefully.');
    if (hasWeather && humidity > 85)
      suggestions.push('High humidity raises fungal blight risk — ensure drainage and airflow.');

    if (suggestions.length === 0) {
      suggestions.push('Maintain current NPK replenishment cycle and soil aeration.');
    }

    return {
      predicted,
      predictedYield: predicted,
      improvement,
      risk,
      suggestions,
      modelType: 'agronomic_crop_response_model',
      districtStatisticalBaseline: {
        source: 'Directorate of Economics and Statistics (DES), Govt of India',
        district: 'Thanjavur',
        crop,
        baselineKgHa: crop.toLowerCase() === 'rice' ? 2700 : base,
      },
      provenance: {
        isMachineLearningValidated: false,
        methodology: 'Rough empirical nutrient and weather estimate (not a trained ML model)',
        limitations: [
          'Calculated from fixed empirical crop response rules, not a trained ML model.',
          'Weather adjustments apply only when rainfall, temperature, or humidity are provided.',
          'District-level APY statistics provide regional historical context, not field ground truth.',
        ],
      },
    };
  }

  static async getIrrigationSchedule(data: any) {
    const crop = data.cropType || 'Rice';
    const rawM = Number(data.soilMoisture);
    const rawT = Number(data.temperature);
    const moisture = Math.max(0, Math.min(100, isNaN(rawM) ? 45 : rawM));
    const temp = Math.max(-10, Math.min(60, isNaN(rawT) ? 30 : rawT));

    const schedule = [];
    if (moisture > 70) {
      schedule.push(
        {
          day: 'Wednesday',
          amount: '10mm',
          note: 'Suppressed watering due to high soil moisture levels.',
        },
        { day: 'Saturday', amount: '12mm', note: 'Routine soil hydration.' }
      );
    } else {
      const heatFactor = temp > 35 ? 'Increased volume' : 'Standard volume';
      if (crop.toLowerCase() === 'rice') {
        schedule.push(
          {
            day: 'Monday',
            amount: temp > 35 ? '25mm' : '20mm',
            note: `${heatFactor} for seedling sub-flooding.`,
          },
          { day: 'Wednesday', amount: '15mm', note: 'Mid-week moisture maintenance.' },
          {
            day: 'Friday',
            amount: temp > 35 ? '25mm' : '20mm',
            note: `${heatFactor} to support high transpiration.`,
          }
        );
      } else {
        schedule.push(
          {
            day: 'Tuesday',
            amount: temp > 35 ? '18mm' : '15mm',
            note: `${heatFactor} for crop root zone.`,
          },
          { day: 'Saturday', amount: temp > 35 ? '20mm' : '15mm', note: 'Weekend crop irrigation.' }
        );
      }
    }
    return schedule;
  }

  static async analyzeSoil(data: any) {
    const rawPh = Number(data.ph);
    const rawN = Number(data.nitrogen);
    const rawP = Number(data.phosphorus);
    const rawK = Number(data.potassium);

    const ph = Math.max(3.0, Math.min(10.0, isNaN(rawPh) ? 6.5 : rawPh));
    const n = Math.max(0, Math.min(300, isNaN(rawN) ? 60 : rawN));
    const p = Math.max(0, Math.min(200, isNaN(rawP) ? 40 : rawP));
    const k = Math.max(0, Math.min(250, isNaN(rawK) ? 50 : rawK));

    let score = 95;
    const recommendations: string[] = [];

    // pH deduction
    const phDiff = Math.abs(ph - 6.5);
    score -= Math.round(phDiff * 15);

    if (ph < 6.0) {
      recommendations.push('Apply agricultural lime (calcium carbonate) to raise acidic pH.');
    } else if (ph > 7.5) {
      recommendations.push('Apply elemental sulfur or organic compost to lower alkaline pH.');
    }

    // NPK deductions
    if (n < 50) {
      score -= 10;
      recommendations.push('Add organic neem cake or Urea to correct low Nitrogen.');
    }
    if (p < 30) {
      score -= 10;
      recommendations.push('Apply Bone meal or rock phosphate to raise Phosphorus levels.');
    }
    if (k < 40) {
      score -= 8;
      recommendations.push('Apply wood ash or muriate of potash to correct Potassium deficit.');
    }

    score = Math.max(30, Math.min(98, score));

    if (recommendations.length === 0) {
      recommendations.push(
        'Soil NPK levels and pH are optimal. Add green manure to maintain organic carbon.'
      );
    }

    return {
      score,
      recommendations,
    };
  }

  static async evaluateClimateRisk(data: any) {
    const rawT = Number(data.temperature);
    const rawH = Number(data.humidity);
    const rawR = Number(data.rainfall);
    const rawW = Number(data.windSpeed);

    const temp = Math.max(-30, Math.min(65, isNaN(rawT) ? 30 : rawT));
    const humidity = Math.max(0, Math.min(100, isNaN(rawH) ? 65 : rawH));
    const rainfall = Math.max(0, Math.min(1000, isNaN(rawR) ? 120 : rawR));
    const windSpeed = Math.max(0, Math.min(200, isNaN(rawW) ? 12 : rawW));

    let riskScore = 20;
    const alerts = [];

    if (temp > 38) {
      riskScore += 25;
      alerts.push({
        type: 'danger',
        title: 'Severe Heatwave Alert',
        body: 'Temperatures exceeding crop threshold. Increase watering schedule.',
      });
    } else if (temp > 34) {
      riskScore += 10;
      alerts.push({
        type: 'warning',
        title: 'High Temperature Advisory',
        body: 'Monitor soil moisture evaporation rate.',
      });
    }

    if (humidity < 35 && temp > 32) {
      riskScore += 15;
      alerts.push({
        type: 'warning',
        title: 'Dry Air Stress',
        body: 'Low atmospheric moisture. High risk of transpiration shock.',
      });
    }

    if (windSpeed > 35) {
      riskScore += 20;
      alerts.push({
        type: 'danger',
        title: 'High Wind Velocity',
        body: 'Crop lodging risk. Postpone any foliar spray applications.',
      });
    }

    if (rainfall > 250) {
      riskScore += 30;
      alerts.push({
        type: 'danger',
        title: 'Excess Rainfall / Flooding',
        body: 'Risk of waterlogging. Clear drainage channels immediately.',
      });
    } else if (rainfall < 40) {
      riskScore += 15;
      alerts.push({
        type: 'warning',
        title: 'Low Precipitation',
        body: 'Deficit rainfall. Rely on alternate irrigation supply.',
      });
    }

    riskScore = Math.min(100, riskScore);

    return {
      riskScore,
      alerts:
        alerts.length > 0
          ? alerts
          : [
              {
                type: 'info',
                title: 'Stable Climate',
                body: 'No immediate agricultural risks detected.',
              },
            ],
    };
  }

  static async simulateClimate(data: any) {
    const BASE_YIELD: Record<string, number> = {
      Rice: 4500,
      Wheat: 3800,
      Corn: 5000,
      Maize: 5000,
      Sugarcane: 70000,
      Millet: 1800,
      Sorghum: 2200,
    };
    const crop = typeof data?.cropType === 'string' && data.cropType ? data.cropType : 'Rice';
    const base = BASE_YIELD[crop] || 3500;

    const calc = (rainfallChange: number, tempChange: number, drought: number) => {
      const r = Math.max(-100, Math.min(100, Number.isFinite(rainfallChange) ? rainfallChange : 0));
      const t = Math.max(-15, Math.min(20, Number.isFinite(tempChange) ? tempChange : 0));
      const d = Math.max(0, Math.min(5, Number.isFinite(drought) ? drought : 0));
      const rainFactor = r > 0 ? 1 + r * 0.003 : 1 + r * 0.006;
      const tempFactor = t > 2 ? 1 - (t - 2) * 0.05 : 1;
      const droughtFactor = Math.max(0.2, 1 - d * 0.08);
      const predicted = Math.max(0, Math.round(base * rainFactor * tempFactor * droughtFactor));
      const changeNum = ((predicted - base) / base) * 100;
      return {
        predicted,
        change: changeNum.toFixed(1),
        impact: `${changeNum > 0 ? '+' : ''}${changeNum.toFixed(1)}%`,
      };
    };

    const custom = calc(
      Number(data?.rainfallChange),
      Number(data?.tempChange),
      Number(data?.drought)
    );
    const presets = [
      { id: 'baseline', label: 'Baseline', rainfall: 0, temp: 0, drought: 0 },
      { id: 'rainDrop', label: '-20% Rain', rainfall: -20, temp: 0, drought: 1 },
      { id: 'warm', label: '+2°C Temp', rainfall: 0, temp: 2, drought: 0 },
      { id: 'drought', label: 'Severe Drought', rainfall: -40, temp: 3, drought: 2 },
      { id: 'elNino', label: 'El Niño', rainfall: -30, temp: 2, drought: 1.5 },
    ].map((p) => ({ ...p, ...calc(p.rainfall, p.temp, p.drought) }));

    return {
      crop,
      base,
      predicted: custom.predicted,
      change: custom.change,
      impact: custom.impact,
      scenarios: presets,
      provenance: {
        isMachineLearningValidated: false,
        methodology: 'Simple sensitivity planning formula (illustrative estimate)',
      },
    };
  }
}
