import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TERMOS_VERSAO, aceitouTermosVigentes, erroDoAceite, metadadosDoAceite, registrarAceite } from "./termos";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};

describe("aceitouTermosVigentes", () => {
  it("só a versão vigente vale", () => {
    expect(aceitouTermosVigentes({ termos_versao: TERMOS_VERSAO })).toBe(true);
    expect(aceitouTermosVigentes({ termos_versao: "2020-01-01" })).toBe(false);
  });

  it("conta sem aceite (antiga ou criada pelo painel) não vale", () => {
    for (const metadados of [undefined, null, {}, "texto", { display_name: "Ana" }]) {
      expect(aceitouTermosVigentes(metadados)).toBe(false);
    }
  });
});

describe("erroDoAceite", () => {
  it("exige as duas caixas", () => {
    expect(erroDoAceite(formulario({}))).toMatch(/Termos de Uso/);
    expect(erroDoAceite(formulario({ aceiteTermos: "on" }))).toMatch(/18 anos/);
    expect(erroDoAceite(formulario({ maioridade: "on" }))).toMatch(/Termos de Uso/);
    expect(erroDoAceite(formulario({ aceiteTermos: "on", maioridade: "on" }))).toBeNull();
  });
});

describe("metadadosDoAceite", () => {
  it("grava a versão e a hora do servidor", () => {
    expect(metadadosDoAceite(new Date("2026-11-03T12:00:00Z"))).toEqual({
      termos_versao: TERMOS_VERSAO,
      termos_aceitos_em: "2026-11-03T12:00:00.000Z",
    });
  });
});

describe("registrarAceite", () => {
  const cliente = (error: { code: string; message: string } | null) => {
    const chamadas: [string, unknown][] = [];
    const supabase = {
      rpc: async (nome: string, args: unknown) => {
        chamadas.push([nome, args]);
        return { error };
      },
    } as unknown as SupabaseClient;
    return { supabase, chamadas };
  };

  it("grava a versão vigente pela função do banco", async () => {
    const { supabase, chamadas } = cliente(null);
    expect(await registrarAceite(supabase)).toBeNull();
    expect(chamadas).toEqual([["registrar_aceite", { p_versao: TERMOS_VERSAO }]]);
  });

  it("antes da 0019 (função ausente) não trava ninguém", async () => {
    expect(await registrarAceite(cliente({ code: "PGRST202", message: "not found" }).supabase)).toBeNull();
  });

  it("outro erro do banco vira mensagem genérica", async () => {
    const erro = await registrarAceite(cliente({ code: "57014", message: "timeout interno" }).supabase);
    expect(erro).toMatch(/Não foi possível registrar/);
    expect(erro).not.toMatch(/timeout/);
  });
});
