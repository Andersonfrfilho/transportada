/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
export const DANFSE_ACCESS_KEY = '35434022261156864000191000000000000126118345436859'

/** Recorte realista de uma NFS-e nacional autorizada (leiaute 1.01), com o DPS aninhado. */
export const DANFSE_XML =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01">' +
  `<infNFSe Id="NFS${DANFSE_ACCESS_KEY}">` +
  '<xLocEmi>Ribeirão Preto</xLocEmi><xLocPrestacao>Ribeirão Preto</xLocPrestacao>' +
  '<nNFSe>7</nNFSe><ambGer>1</ambGer><cStat>100</cStat><dhProc>2026-11-30T12:15:23-03:00</dhProc>' +
  '<nDFSe>1234567</nDFSe>' +
  '<emit><CNPJ>61156864000191</CNPJ><IM>123456</IM><xNome>AFR FERNANDES TRANSPORTES E SERVICOS LTDA</xNome>' +
  '<enderNac><xLgr>Rua das Flores</xLgr><nro>100</nro><xBairro>Centro</xBairro><cMun>3543402</cMun><UF>SP</UF><CEP>14000000</CEP></enderNac>' +
  '<fone>1633334444</fone><email>contato@exemplo.com.br</email></emit>' +
  '<valores><vBC>1524.07</vBC><pAliqAplic>2.00</pAliqAplic><vISSQN>30.48</vISSQN><vLiq>1524.07</vLiq></valores>' +
  '<DPS versao="1.01"><infDPS Id="DPS354340226115686400019100001000000000000001">' +
  '<tpAmb>1</tpAmb><dhEmi>2026-11-30T12:15:20-03:00</dhEmi><serie>1</serie><nDPS>1</nDPS><dCompet>2026-11-30</dCompet>' +
  '<toma><CNPJ>11222333000181</CNPJ><xNome>COMERCIAL ZARAGOZA IMP EXP LTDA</xNome></toma>' +
  '<serv><locPrest><cLocPrestacao>3543402</cLocPrestacao></locPrest><cServ><cTribNac>160201</cTribNac>' +
  '<xDescServ>Prestação de serviço de transporte rodoviário de cargas - 20 NF-e</xDescServ></cServ></serv>' +
  '<valores><vServPrest><vServ>1524.07</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN><pAliq>2.00</pAliq></tribMun></trib></valores>' +
  '</infDPS></DPS></infNFSe></NFSe>'

/** XML autorizado real do Simples Nacional (nota nº 2, 30/11/2026), sem as assinaturas: sem vBC, ISS nem IM. */
export const DANFSE_SIMPLES_ACCESS_KEY = '35434022261156864000191000000000000226117827671307'
export const DANFSE_SIMPLES_DESCRIPTION =
  'Prestação de serviço de transporte rodoviário de cargas em Ribeirão Preto, período 23/11 a 27/11/2026, 20 nota(s): NF-e 938567/2; NF-e 938568/2; NF-e 938569/2; NF-e 938566/2; NF-e 938573/2; NF-e 938570/2; NF-e 938572/2; NF-e 938571/2; NF-e 936735/2; NF-e 936732/2; NF-e 936733/2; NF-e 936731/2; NF-e 936740/2; NF-e 936734/2; NF-e 936736/2; NF-e 936738/2; NF-e 936730/2; NF-e 936739/2; NF-e 936741/2; NF-e 936737/2.'
export const DANFSE_SIMPLES_XML =
  '<?xml version="1.0" encoding="utf-8"?><NFSe versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse">' +
  `<infNFSe Id="NFS${DANFSE_SIMPLES_ACCESS_KEY}"><xLocEmi>Ribeirão Preto</xLocEmi><xLocPrestacao>Ribeirão Preto</xLocPrestacao>` +
  '<nNFSe>2</nNFSe><ambGer>1</ambGer><cStat>100</cStat><dhProc>2026-11-30T13:15:22-03:00</dhProc><nDFSe>2581</nDFSe>' +
  '<emit><CNPJ>61156864000191</CNPJ><xNome>AFR FERNANDES TRANSPORTES E SERVICOS LTDA</xNome>' +
  '<enderNac><xLgr>AVENIDA MOGIANA</xLgr><nro>2296</nro><xBairro>INDEPENDENCIA</xBairro><cMun>3543402</cMun><UF>SP</UF><CEP>14076400</CEP></enderNac></emit>' +
  '<valores><vLiq>1524.07</vLiq></valores>' +
  '<DPS versao="1.01"><infDPS Id="DPS354340226115686400019100001195368170100558"><tpAmb>1</tpAmb><dhEmi>2026-11-30T13:15:20-03:00</dhEmi>' +
  '<dCompet>2026-11-30</dCompet><prest><CNPJ>61156864000191</CNPJ><regTrib><opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib></prest>' +
  '<toma><CNPJ>05868574001090</CNPJ><xNome>COMERCIAL ZARAGOZA IMP EXP LTDA</xNome></toma>' +
  `<serv><locPrest><cLocPrestacao>3543402</cLocPrestacao></locPrest><cServ><cTribNac>160201</cTribNac><cNBS>105011900</cNBS><xDescServ>${DANFSE_SIMPLES_DESCRIPTION}</xDescServ></cServ></serv>` +
  '<valores><vServPrest><vServ>1524.07</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><pTotTribSN>4.50</pTotTribSN></totTrib></trib></valores>' +
  '</infDPS></DPS></infNFSe></NFSe>'
