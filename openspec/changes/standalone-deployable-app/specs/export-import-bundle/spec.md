# Delta for Export Import Bundle

## MODIFIED Requirements

### Requirement: Contrato de bundle portable

El manifest derivado MUST declarar `channels` soportados por el runtime de destino para beta
(`api`, `webchat`) y MUST incluir `runtime.minVersion` semver compatible con el standalone
que servirá el bundle. El loader standalone MUST rechazar bundles cuyos canales declarados
incluyan valores no servidos por esa versión de runtime.

#### Scenario: Beta bundle declares api and webchat

- GIVEN a BotVersion exported for beta standalone
- WHEN the manifest is derived
- THEN `channels` includes `api` and `webchat`
- AND `runtime.minVersion` is set to a supported semver

#### Scenario: Unsupported channel fails standalone load

- GIVEN a bundle whose manifest declares channel `whatsapp` before whatsapp-channel ships
- WHEN standalone load runs
- THEN loading fails with `UNSUPPORTED_CHANNEL`
- AND startup does not proceed

### Requirement: Loader y CLI autónomos

Además del CLI one-shot, el runtime autónomo MUST poder operar como servicio HTTP persistente
documentado, usando el mismo loader y reglas de validación.

#### Scenario: Service uses same loader as CLI validate

- GIVEN an invalid bundle directory
- WHEN either CLI `validate` or HTTP service startup runs
- THEN both reject with equivalent diagnostic codes
