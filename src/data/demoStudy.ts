import type { DemoSampleNote, ObservationRow, Study } from '../types';
import { validateObservation } from '../utils/validation';

export const DEMO_STUDY_ID = 'demo_water_point_survey';

export function createDemoStudy(): Study {
  const now = new Date().toISOString();
  return {
    id: DEMO_STUDY_ID,
    title: 'Community Water Point Survey',
    description:
      'Daily field checks of community boreholes and shallow wells measuring pH, turbidity, flow rate, water colour, chlorine residual, pump type, and working status.',
    isDemo: true,
    approvedAt: now,
    createdAt: now,
    updatedAt: now,
    fields: [
      {
        id: 'dw_site',
        key: 'site',
        name: 'Site name',
        type: 'text',
        required: true,
        description: 'Borehole or well identifier (no personal names)',
      },
      {
        id: 'dw_pump_type',
        key: 'pump_type',
        name: 'Pump type',
        type: 'select',
        choices: ['hand pump', 'solar pump', 'gravity tap', 'protected spring'],
        required: false,
      },
      {
        id: 'dw_ph',
        key: 'ph',
        name: 'pH',
        type: 'number',
        unit: 'pH',
        min: 6.5,
        max: 8.5,
        required: true,
        description: 'WHO safe drinking water guideline range',
      },
      {
        id: 'dw_turbidity',
        key: 'turbidity',
        name: 'Turbidity',
        type: 'number',
        unit: 'NTU',
        min: 0,
        max: 5,
        required: false,
      },
      {
        id: 'dw_flow_rate',
        key: 'flow_rate',
        name: 'Flow rate',
        type: 'number',
        unit: 'L/min',
        min: 0,
        max: 100,
        required: true,
      },
      {
        id: 'dw_colour',
        key: 'colour',
        name: 'Water colour',
        type: 'select',
        choices: ['clear', 'slightly cloudy', 'muddy', 'rusty'],
        required: true,
      },
      {
        id: 'dw_chlorine',
        key: 'chlorine',
        name: 'Chlorine residual',
        type: 'number',
        unit: 'mg/L',
        min: 0.2,
        max: 2.0,
        required: false,
      },
      {
        id: 'dw_functioning',
        key: 'functioning',
        name: 'Functioning',
        type: 'boolean',
        required: true,
      },
    ],
  };
}

export function createDemoRows(study: Study): ObservationRow[] {
  const baseTime = Date.now() - 1000 * 60 * 60 * 4;
  const rawSamples: Array<{
    id: string;
    offsetMin: number;
    source: 'audio' | 'text' | 'sample';
    language: 'en' | 'sw';
    transcript: string;
    values: Record<string, string | number | boolean | null>;
    location?: { latitude: number; longitude: number; accuracyMeters: number };
  }> = [
    {
      id: 'demo_row_1',
      offsetMin: 0,
      source: 'sample',
      language: 'en',
      transcript:
        'Borehole 3 at the north market. Hand pump, pH 6.8, turbidity 1.4 NTU, flow rate 22.5 litres per minute, water is clear, chlorine 0.6 mg per litre, functioning normally.',
      values: {
        site: 'Borehole 3 (North Market)',
        pump_type: 'hand pump',
        ph: 6.8,
        turbidity: 1.4,
        flow_rate: 22.5,
        colour: 'clear',
        chlorine: 0.6,
        functioning: true,
      },
      location: { latitude: 0.34761, longitude: 32.58252, accuracyMeters: 6 },
    },
    {
      id: 'demo_row_2',
      offsetMin: 38,
      source: 'sample',
      language: 'en',
      transcript:
        'Solar kiosk east ridge, solar pump, pH 7.4, turbidity 0.8, flow rate 41 litres per minute, clear water, chlorine 0.9, pump is working.',
      values: {
        site: 'Solar Kiosk East Ridge',
        pump_type: 'solar pump',
        ph: 7.4,
        turbidity: 0.8,
        flow_rate: 41,
        colour: 'clear',
        chlorine: 0.9,
        functioning: true,
      },
      location: { latitude: 0.35102, longitude: 32.58914, accuracyMeters: 8 },
    },
    {
      id: 'demo_row_3',
      offsetMin: 95,
      source: 'sample',
      language: 'en',
      transcript:
        'Shallow well 7 near the lower crossing. Hand pump, pH 9.1, turbidity 6.8, flow rate 9.2 litres per minute, water looks slightly cloudy, functioning yes.',
      values: {
        site: 'Shallow Well 7',
        pump_type: 'hand pump',
        ph: 9.1,
        turbidity: 6.8,
        flow_rate: 9.2,
        colour: 'slightly cloudy',
        chlorine: null,
        functioning: true,
      },
      location: { latitude: 0.34284, longitude: 32.5764, accuracyMeters: 11 },
    },
    {
      id: 'demo_row_4',
      offsetMin: 152,
      source: 'sample',
      language: 'en',
      transcript:
        'Protected spring west valley, pH 6.9, flow rate 14.5 litres per minute, clear water, no chlorine reading taken, spring is working.',
      values: {
        site: 'Protected Spring West Valley',
        pump_type: 'protected spring',
        ph: 6.9,
        turbidity: null,
        flow_rate: 14.5,
        colour: 'clear',
        chlorine: null,
        functioning: true,
      },
    },
  ];

  return rawSamples.map((sample) => {
    const timestamp = new Date(baseTime + sample.offsetMin * 60 * 1000).toISOString();
    return {
      id: sample.id,
      studyId: study.id,
      values: sample.values,
      transcript: sample.transcript,
      flags: validateObservation(sample.values, study.fields),
      source: sample.source,
      language: sample.language,
      location: sample.location
        ? { ...sample.location, capturedAt: timestamp }
        : null,
      recordedAt: timestamp,
      confirmedAt: timestamp,
    };
  });
}

export const DEMO_SAMPLE_NOTES: DemoSampleNote[] = [
  {
    id: 'sample_clean',
    label: 'Clean borehole check',
    context: 'All readings normal',
    language: 'en',
    highlights: 'pH 7.1 · 18.4 L/min · clear',
    spokenText:
      'Borehole twelve, roadside stop. Hand pump, pH seven point one, turbidity one point two NTU, flow rate eighteen point four litres per minute, water is clear, chlorine residual zero point five, pump is functioning.',
  },
  {
    id: 'sample_flagged',
    label: 'Missing & out-of-range check',
    context: 'Tests deterministic flagging',
    language: 'en',
    highlights: 'pH 5.6 (low) · flow rate omitted',
    spokenText:
      'Spring box four below the hill terrace. Protected spring, pH five point six, turbidity four point zero, water looks rusty, working yes. I did not get a flow rate or chlorine reading today.',
  },
  {
    id: 'sample_swahili',
    label: 'Swahili field note',
    context: 'Multilingual extraction',
    language: 'sw',
    highlights: 'Swahili → structured English columns',
    spokenText:
      'Kisima cha nane, pampu ya mkono. pH saba nukta mbili, maji ni safi, kasi ya mtiririko ni lita ishirini na tatu kwa dakika, klorini sifuri nukta nne, inafanya kazi ndio.',
  },
];

export const EXAMPLE_STUDY_DESCRIPTIONS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Water point checks',
    prompt:
      'Checking rural boreholes daily for site ID, pH (6.5 to 8.5), turbidity in NTU (0 to 5), flow rate in L/min, water colour (clear, slightly cloudy, muddy, rusty), and whether the pump is functioning.',
  },
  {
    label: 'Maize crop plots',
    prompt:
      'Weekly agronomy survey of maize plots recording plot code, plant height in cm (10 to 300), leaf stage, pest damage level (none, mild, moderate, severe), soil moisture (dry, damp, wet), and flowering status.',
  },
  {
    label: 'Cold-chain clinic audit',
    prompt:
      'Daily clinic vaccine fridge inspection logging clinic code, fridge temperature in Celsius (2 to 8), power source (grid, solar, generator), door seal condition (good, worn, damaged), and backup battery ready yes or no.',
  },
];
