import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { configDaAreaSchema } from "@/lib/area-do-cliente/config";
import { andar, linhasDesenhadas, novaPratica, pousoDeHoje, tracoDe } from "@/lib/area-do-cliente/estrela";
import { maoDaCliente, podeAbrirATravessia } from "@/lib/area-do-cliente/estrela-servidor";
import { FALAS } from "@/app/c/[org]/travessia/_falas";

const FUSO = "America/Sao_Paulo";
const dia = (n: number) => new Date(Date.UTC(2026, 0, n, 15)).toISOString();
const praticas = (n: number, ref: string | null = "paz") => Array.from({ length: n }, (_, i) => ({ ref, created_at: dia(n - i) }));

describe("quem abre a Travessia", () => {
  const ela = "11111111-1111-4111-8111-111111111111";
  const teste = configDaAreaSchema.parse({ ativo: true, travessia: { contatos_de_teste: [ela] } });
  it("desligada, só a ficha de teste; ausente, ninguém; ligada, todas", () => {
    expect(podeAbrirATravessia(teste, ela)).toBe(true);
    expect(podeAbrirATravessia(teste, "22222222-2222-4222-8222-222222222222")).toBe(false);
    expect(podeAbrirATravessia(configDaAreaSchema.parse({ ativo: true }), ela)).toBe(false);
    expect(podeAbrirATravessia(configDaAreaSchema.parse({ ativo: true, travessia: { ativo: true } }), "x")).toBe(true);
  });
});

describe("a mão", () => {
  it("conta dias com prática, uma estrela por dia no fuso da empresa, e recomeça depois da 22ª", () => {
    expect(maoDaCliente([], "2026-01-01", FUSO)).toEqual({ n: 0, palavra: null, feitaHoje: false });
    // 01:00 UTC do dia 2 ainda é dia 1 em São Paulo.
    const doisNoMesmoDia = [{ ref: "coragem", created_at: "2026-01-02T01:00:00Z" }, { ref: "paz", created_at: "2026-01-01T15:00:00Z" }];
    expect(maoDaCliente(doisNoMesmoDia, "2026-01-01", FUSO)).toEqual({ n: 1, palavra: "coragem", feitaHoje: true });
    expect(maoDaCliente(praticas(22), "2026-01-22", FUSO).n).toBe(22);
    expect(maoDaCliente(praticas(23), "2026-01-24", FUSO).n).toBe(1);
    expect(maoDaCliente(praticas(1, "outra coisa"), "2026-01-01", FUSO).palavra).toBeNull();
  });
  it("a estrela de hoje pousa no próximo lugar; repetir no mesmo dia pousa na mesma", () => {
    expect(pousoDeHoje({ n: 3, palavra: null, feitaHoje: false })).toEqual({ acesas: 3, lugar: 4 });
    expect(pousoDeHoje({ n: 3, palavra: null, feitaHoje: true })).toEqual({ acesas: 3, lugar: 3 });
    expect(pousoDeHoje({ n: 22, palavra: null, feitaHoje: false })).toEqual({ acesas: 0, lugar: 1 });
  });
});

describe("a prática", () => {
  it("a estrela é um traço só, que passa pelas oito pontas e fecha", () => {
    const t = Array.from({ length: 8 }, (_, i) => tracoDe(i));
    expect(new Set(t.map((x) => x[0])).size).toBe(8);
    t.forEach((x, i) => expect(x[1]).toBe(t[(i + 1) % 8]?.[0]));
  });
  it("guiada, dura 160 s e termina com as oito linhas", () => {
    const s = novaPratica();
    let seg = 0;
    while (!s.fim && seg < 400) {
      andar(s, 0.05);
      seg += 0.05;
    }
    expect(Math.abs(seg - 160)).toBeLessThan(2);
    expect(linhasDesenhadas(s)).toBe(8);
  });
  it("no dedo dela, espera enquanto segura, solta quando ela solta, e nunca fica presa", () => {
    const s = Object.assign(novaPratica(), { dedo: true, aoVivo: true });
    for (let i = 0; i < 110; i++) andar(s, 0.05);
    expect(s.fase).toBe("puxa");
    s.dedo = false;
    expect(andar(s, 0.05)).toBe("solta");
    for (let i = 0; i < 200; i++) andar(s, 0.05);
    expect(s).toMatchObject({ aoVivo: false, feitas: 1 });
    const presa = Object.assign(novaPratica(), { dedo: true, aoVivo: true });
    let seg = 0;
    while (!presa.fim && seg < 400) {
      andar(presa, 0.05);
      seg += 0.05;
    }
    expect(presa.fim).toBe(true);
  });
});

it("toda fala tem o seu áudio", () => {
  for (const id of Object.keys(FALAS)) expect(existsSync(`public/area-voz/estrela/${id}.mp3`), id).toBe(true);
});
