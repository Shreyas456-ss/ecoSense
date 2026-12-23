export interface BackendIntervention {
  id: string;
  type: string;
  start_time: string;
  before_gas: number;
  before_temperature: number;
  before_humidity: number;
  before_noise: number;
  status: 'active' | 'completed';
  after_gas?: number;
  after_temperature?: number;
  after_humidity?: number;
  after_noise?: number;
  end_time?: string;
  reduction_percentage?: number | null;
  result?: string;
}

interface InterventionApiResponse {
  message?: string;
  error?: string;
  intervention?: BackendIntervention;
  interventions?: BackendIntervention[];
}
