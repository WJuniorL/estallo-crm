import { describe, expect, it } from "vitest";

import { SQL_MARCAR_JA_ATENDIDOS } from "../../lib/automation/converter-followup-atendidos";
import {
  GOV_CONTACT_1,
  GOV_CONTACT_2,
  GOV_CONTACT_3,
  GOV_CONV_AGENT_B,
  GOV_CONV_CLAIM,
  GOV_CONV_UNASSIGNED,
  GOV_ORG,
  GOV_SESSION,
  lastLine,
  seedGov,
  sql,
} from "./gov-helpers";

// Ids próprios (sufixo 9) para não colidir com os outros invariantes que usam o seed.
const VERSAO = "cccccccc-9999-4000-8000-000000000001";
const FLUXO = "cccccccc-9999-4000-8000-000000000002";
const OUTRO_FLUXO = "cccccccc-9999-4000-8000-000000000003";
const REGRA = "cccccccc-9999-4000-8000-000000000004";

// $1 organização, $2 fluxo antigo, $3 regra nova — a mesma instrução que a virada roda.
const marcar = () =>
  sql(
    SQL_MARCAR_JA_ATENDIDOS.replace(/\$1/g, `'${GOV_ORG}'`)
      .replace(/\$2/g, `'${FLUXO}'`)
      .replace(/\$3/g, `'${REGRA}'`),
  );
const registros = (contato: string) =>
  lastLine(
    sql(`select count(*) from event_log where organization_id='${GOV_ORG}' and event_type='conversation.silent_for'
           and entity_id='${contato}' and payload->>'rule_id'='${REGRA}'`),
  );

describe("conversão do fluxo de silêncio — quem o fluxo antigo já atendeu não recebe a mensagem de novo", () => {
  it("marca só quem foi iniciado DEPOIS da última mensagem do cliente, com a âncora que a varredura usa", () => {
    seedGov();
    sql(`
      insert into followup_flow_versions (id, organization_id, graph) values ('${VERSAO}', '${GOV_ORG}', '{}') on conflict do nothing;
      insert into followup_flow_pointers (id, organization_id, name, status, trigger_config) values
        ('${FLUXO}', '${GOV_ORG}', 'inv silencio', 'active', '{"kind":"silence"}'),
        ('${OUTRO_FLUXO}', '${GOV_ORG}', 'inv outro', 'active', '{"kind":"silence"}') on conflict do nothing;
      -- C1: cliente falou às 10:00 (com microssegundos) e o fluxo começou depois → atendido.
      -- C2: o fluxo começou ANTES da última mensagem do cliente (episódio velho) → elegível.
      -- C3: só passou por OUTRO fluxo → elegível.
      insert into messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, sent_at, service_revision)
        select '${GOV_ORG}', v.conv, '${GOV_SESSION}', v.contato, 'text', 'inbound', v.quando::timestamptz, 1
          from (values ('${GOV_CONV_UNASSIGNED}'::uuid, '${GOV_CONTACT_1}'::uuid, '2026-12-15 10:00:00.123456+00'),
                       ('${GOV_CONV_AGENT_B}'::uuid, '${GOV_CONTACT_2}'::uuid, '2026-12-15 12:00:00+00'),
                       ('${GOV_CONV_CLAIM}'::uuid, '${GOV_CONTACT_3}'::uuid, '2026-12-15 12:00:00+00')) v(conv, contato, quando);
      insert into followup_enrollments (organization_id, pointer_id, version_id, contact_id, current_node_id, status, started_at) values
        ('${GOV_ORG}', '${FLUXO}', '${VERSAO}', '${GOV_CONTACT_1}', 'n1', 'completed', '2026-12-15 11:00:00+00'),
        ('${GOV_ORG}', '${FLUXO}', '${VERSAO}', '${GOV_CONTACT_2}', 'n1', 'completed', '2026-12-15 09:00:00+00'),
        ('${GOV_ORG}', '${OUTRO_FLUXO}', '${VERSAO}', '${GOV_CONTACT_3}', 'n1', 'completed', '2026-12-15 13:00:00+00');
    `);

    marcar();

    expect(registros(GOV_CONTACT_1)).toBe("1");
    expect(registros(GOV_CONTACT_2)).toBe("0");
    expect(registros(GOV_CONTACT_3)).toBe("0");
    // A âncora tem de ser byte a byte a que a varredura calcula: new Date(sent_at).toISOString().
    expect(
      lastLine(
        sql(
          `select payload->>'ancora' || '|' || status from event_log where entity_id='${GOV_CONTACT_1}' and payload->>'rule_id'='${REGRA}'`,
        ),
      ),
    ).toBe(`${new Date("2026-12-15T10:00:00.123456Z").toISOString()}|done`);
  });

  it("contraprova: o registro nasce consumido — a regra não o recebe como acontecimento novo", () => {
    expect(
      lastLine(
        sql(
          `select count(*) from event_log where payload->>'rule_id'='${REGRA}' and status = 'pending'`,
        ),
      ),
    ).toBe("0");
  });
});
