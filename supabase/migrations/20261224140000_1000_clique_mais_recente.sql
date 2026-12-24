-- 1000 — o clique MAIS RECENTE do contato, ao lado do primeiro toque.
--
-- A venda era sempre ligada ao primeiro anúncio da pessoa: quem voltava semanas depois por outro anúncio e comprava era
-- creditada ao clique antigo (fora da janela da Meta) e à campanha antiga. `source_metadata.ad_last` guarda o último
-- clique; as chaves do primeiro toque (origem, relatórios, receita atribuída) não mudam.
-- Mesma assinatura, então os privilégios existentes ficam. Só função: nenhuma linha é reescrita ao aplicar.
create or replace function public.fn_estampar_atribuicao_de_anuncio(
  p_org uuid,
  p_contact uuid,
  p_platform text,
  p_metadata jsonb
) returns void
  language plpgsql
  security definer
  set search_path to 'public'
as $$
begin
  update public.contacts
  set
    source = p_platform,
    source_metadata = source_metadata || p_metadata,
    updated_at = now()
  where id = p_contact
    and organization_id = p_org
    and source_metadata->>'ad_platform' is null;

  -- O clique mais recente anda à parte do primeiro toque: só o envio da venda à plataforma o lê. Mensagem reentregue
  -- traz o mesmo clique e não regrava.
  update public.contacts
  set
    source_metadata = source_metadata || jsonb_build_object('ad_last', jsonb_build_object(
      'ad_platform', p_platform,
      'ad_source_id', p_metadata->>'ad_source_id',
      'ad_id', p_metadata->>'ad_id',
      'ad_captured_at', p_metadata->>'ad_captured_at'
    )),
    updated_at = now()
  where id = p_contact
    and organization_id = p_org
    and coalesce(p_metadata->>'ad_source_id', '') <> ''
    and source_metadata->'ad_last'->>'ad_source_id' is distinct from p_metadata->>'ad_source_id';
end;
$$;
