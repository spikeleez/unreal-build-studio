## [v2.5.0] — Upload Nativo para Google Drive (Shared Drives), Staging Temporário e Importação Guiada de Perfis

### Novidades

- **Nova aba Nuvem (Google Drive & Drives Compartilhados com 0 GB pessoal)**:
  - Upload direto para a **Google Drive API v3** sem precisar instalar o *Google Drive for Desktop* no PC, com envio resumível em chunks de 8 MiB e barra de progresso em tempo real.
  - Suporte completo a **3 fluxos para não gastar a cota pessoal**: **Gmail pessoal via OAuth 2.0 PKCE + Drive Compartilhado (Shared Drive)** do Google Workspace da empresa, **Service Account (`.json` com assinatura JWT RS256)** sem login individual, ou **Conta Google dedicada da empresa**.
  - Todas as credenciais (refresh tokens e chaves privadas RSA) ficam criptografadas no **Cofre DPAPI do Windows** e nunca são exportadas nos perfis.
- **Destino de saída em abas no Overlay (`Manual (PC)` | `Google Drive`)**:
  - Seletor direto em *Build & Unreal* para escolher a conta conectada, o Drive Compartilhado (com destaque verde **Cota da empresa · 0 GB pessoal**) e navegar/criar pastas remotas (`+ Nova pasta`) ao vivo.
  - **Staging temporário automático (`%TEMP%\UnrealBuildStudio\CloudStaging`)**: ao ativar a limpeza local após o upload (padrão no modo Google Drive), o aplicativo gerencia automaticamente uma pasta temporária segura no Windows, envia o `.zip` ao Google Drive, gera o link compartilhável automaticamente para os **Webhooks (Discord / Slack)** e apaga os arquivos locais ao concluir — sem exigir configuração de caminho local.
- **Assistente Inteligente de Importação de Perfis (`.json`)**:
  - Novo botão **Importar Perfil** direto no topo do Hub (além do menu `···` e *Info da Build*) que abre uma tela de revisão antes de salvar qualquer alteração.
  - Preenche automaticamente tudo o que existe no PC da pessoa (vincula a projetos já cadastrados no Hub ou localiza o `.uproject` no disco, casa a Unreal Engine instalada, conecta automaticamente à conta Google Drive local, ativa o staging temporário e reconcilia o versionamento inteligente sem colisões).
  - Mostra claramente o que já está pronto, o que foi omitido por segurança e oferece **campos diretos na mesma tela** (`.uproject`, conta Google Drive, login Steam, URLs de Webhooks e GitHub PAT opcional) para salvar direto no perfil e no Cofre DPAPI sem precisar navegar por várias abas.
