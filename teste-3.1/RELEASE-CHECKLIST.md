# PlanejaAula IA — Beta 4.1.8
Status: candidato interno em desenvolvimento; não aprovado para produção.

## Restrições
- Preservar index.html oficial e identidade PWA (manifest id, scope e start_url ./).
- Firebase planejaaula-ia no Spark; não ativar faturamento.
- cloudEnabled permanece false até aprovação explícita e validação dos requisitos.
- Não apagar localStorage, IndexedDB ou dados de usuários para atualizar o aplicativo.

## Evidências anteriores
- 41 verificações de isolamento Firestore no emulador, relatadas como aprovadas.
- Diagnósticos reais de autenticação, leitura, escrita e recuperação entre dispositivos com dados sintéticos.
- GitHub Actions 48465875435 aprovado; não equivale a teste de navegador.

## Critérios obrigatórios antes de publicar
- [ ] Validar login, saída e troca de duas contas reais de teste.
- [ ] Integrar editores principais ao armazenamento individual; impedir exposição de dados legados entre contas.
- [ ] Validar importação explícita, exportação e restauração de backup sem perda.
- [ ] Validar fila, envio, recuperação remota e resolução de conflitos de ponta a ponta.
- [ ] Validar regras Firestore implantadas, limites e formatos de documentos.
- [ ] Validar atualização PWA, cache coerente, abertura offline e reconexão em Android e computador.
- [ ] Validar acessibilidade, responsividade e desempenho medido.
- [ ] Executar regressões automatizadas no commit candidato e registrar resultados.
- [ ] Revisar privacidade, consentimento e tratamento de dados pessoais.
- [ ] Aprovação explícita do responsável antes de liberar sincronização ou promover a Beta.

## Recuperação e rollback
Antes de atualizar, exportar materiais e demais dados pelas ferramentas disponíveis; verificar os arquivos. A exportação completa e a restauração ainda precisam ser validadas. Não tratar cópias locais por UID como backup remoto.
Em caso de regressão, identificar o último commit comprovadamente estável, reverter apenas alterações da Beta por novo commit revisado, incrementar a versão do cache e testar atualização sem apagar dados. Não reverter o repositório inteiro nem alterar a versão oficial. Se houver risco de dados, manter sincronização desativada e interromper novas gravações até diagnóstico.

## Registro de publicação
Registrar commit, data, testes, limitações, alterações de esquema, versão do cache e aprovação. A numeração de desenvolvimento não significa lançamento público.
