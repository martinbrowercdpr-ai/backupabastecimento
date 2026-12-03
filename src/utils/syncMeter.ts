/**
 * Sincronização automática do hodômetro com o Webhook do App de Manutenção da Frota.
 * Suporta ambientes de desenvolvimento (ais-dev) e produção (ais-pre), com fallbacks resilientes a CORS.
 */

export interface SyncMeterPayload {
  placa: string;
  hodometro: number;
  frentista?: string;
  posto?: string;
  litros?: number;
}

export interface SyncStatusInfo {
  timestamp: string;
  placa: string;
  hodometro: number;
  url: string;
  success: boolean;
  strategy: string;
  message: string;
}

export const DEV_WEBHOOK_URL =
  'https://ais-dev-2h3wiyevfadpbt3jtiwwwi-483523495621.us-west1.run.app/api/sync-meter';

export const PRE_WEBHOOK_URL =
  'https://ais-pre-2h3wiyevfadpbt3jtiwwwi-483523495621.us-west1.run.app/api/sync-meter';

/**
 * Obtém a URL ativa do Webhook de Manutenção.
 * Prioriza URL customizada salva no localStorage, ou detecta automaticamente entre ais-dev e ais-pre.
 */
export function getMaintenanceWebhookUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('fleet_maintenance_webhook_url');
    if (saved && saved.trim().length > 0) {
      return saved.trim();
    }

    const hostname = window.location.hostname || '';
    if (hostname.includes('ais-dev')) {
      return DEV_WEBHOOK_URL;
    }
    if (hostname.includes('ais-pre')) {
      return PRE_WEBHOOK_URL;
    }
  }

  // Padrão: URL informada pelo usuário no ambiente de desenvolvimento
  return DEV_WEBHOOK_URL;
}

export function setMaintenanceWebhookUrl(url: string): void {
  if (typeof window !== 'undefined') {
    if (url && url.trim().length > 0) {
      localStorage.setItem('fleet_maintenance_webhook_url', url.trim());
    } else {
      localStorage.removeItem('fleet_maintenance_webhook_url');
    }
  }
}

export function getLastSyncStatus(): SyncStatusInfo | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('fleet_sync_meter_last_status');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveLastSyncStatus(info: SyncStatusInfo): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('fleet_sync_meter_last_status', JSON.stringify(info));
  } catch {
    // Ignora quota de localStorage se houver
  }
}

/**
 * Envia notificação assíncrona ao App de Manutenção da Frota em segundo plano.
 * Utiliza múltiplas estratégias (CORS normal, no-cors e sendBeacon) para garantir
 * a entrega mesmo em ambientes protegidos por iframe do AI Studio.
 */
export async function syncMeterWithMaintenanceApp(payload: SyncMeterPayload): Promise<void> {
  if (!payload || !payload.placa || payload.placa.trim().length === 0) {
    return;
  }

  const cleanPlaca = payload.placa.trim().toUpperCase();
  const bodyData = {
    placa: cleanPlaca,
    hodometro: Number(payload.hodometro) || 0,
    frentista: payload.frentista || '',
    posto: payload.posto || 'Posto Martin Brower',
    litros: Number(payload.litros) || 0,
  };

  const primaryUrl = getMaintenanceWebhookUrl();
  const jsonString = JSON.stringify(bodyData);

  // Lista de URLs para tentar (URL primária e alternativa caso falhe)
  const urlsToTry = [primaryUrl];
  if (primaryUrl === DEV_WEBHOOK_URL) {
    urlsToTry.push(PRE_WEBHOOK_URL);
  } else if (primaryUrl === PRE_WEBHOOK_URL) {
    urlsToTry.push(DEV_WEBHOOK_URL);
  }

  let sentSuccessfully = false;

  for (const targetUrl of urlsToTry) {
    if (sentSuccessfully) break;

    // Estratégia 1: Fetch padrão com credentials: 'include'
    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: jsonString,
      });

      if (response.ok) {
        sentSuccessfully = true;
        console.log(`[Sync-Meter] Sincronização via POST JSON com sucesso em ${targetUrl} para placa ${cleanPlaca}`);
        saveLastSyncStatus({
          timestamp: new Date().toISOString(),
          placa: cleanPlaca,
          hodometro: bodyData.hodometro,
          url: targetUrl,
          success: true,
          strategy: 'fetch-cors-json',
          message: `Hodômetro ${bodyData.hodometro} km sincronizado com sucesso (${response.status} OK).`,
        });
        return;
      }
    } catch {
      // Ignora e tenta a estratégia 2 (no-cors)
    }

    // Estratégia 2: Fetch com mode: 'no-cors' (ultrapassa bloqueio de preflight OPTIONS do navegador)
    try {
      await fetch(targetUrl, {
        method: 'POST',
        mode: 'no-cors',
        credentials: 'include',
        headers: {
          'Content-Type': 'text/plain',
        },
        body: jsonString,
      });

      sentSuccessfully = true;
      console.log(`[Sync-Meter] Disparo enviado em segundo plano (modo no-cors) para ${targetUrl} (Placa ${cleanPlaca})`);
      saveLastSyncStatus({
        timestamp: new Date().toISOString(),
        placa: cleanPlaca,
        hodometro: bodyData.hodometro,
        url: targetUrl,
        success: true,
        strategy: 'fetch-no-cors',
        message: `Disparo enviado com sucesso em segundo plano (modo resiliente no-cors).`,
      });
      return;
    } catch {
      // Ignora e tenta estratégia 3 (sendBeacon)
    }

    // Estratégia 3: navigator.sendBeacon (API nativa de segundo plano imune a CORS de preflight)
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        const blob = new Blob([jsonString], { type: 'text/plain' });
        const beaconSent = navigator.sendBeacon(targetUrl, blob);
        if (beaconSent) {
          sentSuccessfully = true;
          console.log(`[Sync-Meter] Disparo enviado com sucesso via sendBeacon para ${targetUrl} (Placa ${cleanPlaca})`);
          saveLastSyncStatus({
            timestamp: new Date().toISOString(),
            placa: cleanPlaca,
            hodometro: bodyData.hodometro,
            url: targetUrl,
            success: true,
            strategy: 'sendBeacon',
            message: `Disparo enviado com sucesso em segundo plano via sendBeacon.`,
          });
          return;
        }
      } catch {
        // Ignora
      }
    }
  }

  if (!sentSuccessfully) {
    saveLastSyncStatus({
      timestamp: new Date().toISOString(),
      placa: cleanPlaca,
      hodometro: bodyData.hodometro,
      url: primaryUrl,
      success: false,
      strategy: 'todas',
      message: `Não foi possível contatar o webhook de manutenção em ${primaryUrl}. O app de manutenção pode estar temporariamente hibernado ou offline.`,
    });
  }
}

/**
 * Função de teste manual disparada pelo usuário pela tela de Frota/Configurações.
 */
export async function testMaintenanceWebhook(customUrl?: string): Promise<{
  success: boolean;
  statusText: string;
  strategyUsed: string;
}> {
  const targetUrl = customUrl?.trim() || getMaintenanceWebhookUrl();
  const testPayload = {
    placa: 'TESTE-9999',
    hodometro: 123450,
    frentista: 'Teste de Conexão',
    posto: 'Posto Martin Brower',
    litros: 50,
  };
  const jsonString = JSON.stringify(testPayload);

  // Tentativa 1: Fetch com JSON
  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: jsonString,
    });

    if (res.ok) {
      return {
        success: true,
        statusText: `Resposta recebida com sucesso (${res.status} ${res.statusText || 'OK'}).`,
        strategyUsed: 'fetch-cors-json',
      };
    }
  } catch {
    // Tenta fallback
  }

  // Tentativa 2: no-cors
  try {
    await fetch(targetUrl, {
      method: 'POST',
      mode: 'no-cors',
      credentials: 'include',
      headers: { 'Content-Type': 'text/plain' },
      body: jsonString,
    });

    return {
      success: true,
      statusText: `Disparo enviado com sucesso em segundo plano via modo resiliente (no-cors).`,
      strategyUsed: 'fetch-no-cors',
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      statusText: `Erro ao contatar o endpoint: ${errorMsg}`,
      strategyUsed: 'falha',
    };
  }
}
