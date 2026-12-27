# AppHost e service defaults

::: tip Em resumo
Dois projetos do repositório não fazem nenhum trabalho do banco. O AppHost inicia o KurrentDB e os quatro programas com um
comando e diz a cada programa onde está o banco de dados. Os service defaults são as configurações que todos os programas
compartilham: logs, métricas, traces e health checks. Esta página percorre os dois e diz o que são as duas pastas que
sobraram ao lado deles.
:::

## Abrindo o banco de manhã {#opening-the-bank-in-the-morning}

Alguém precisa destrancar a porta, acender as luzes e conferir se o arquivo está aberto antes de os funcionários se
sentarem. Essa pessoa não aprova empréstimos, mas sem ela ninguém conseguiria começar.

O AppHost é essa pessoa. Ele é necessário na máquina de quem desenvolve. Num servidor, uma
[ferramenta de deploy](/pt-BR/run/kedgr) assume o papel.

## O AppHost {#the-apphost}

O [Aspire](https://aspire.dev/) é uma ferramenta da Microsoft para rodar uma aplicação formada por vários programas e
contêineres. Você descreve as partes num pequeno programa C#, o **AppHost**. O do exemplo é um arquivo só,
[`Program.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs). Ele começa pelo banco de dados:

```csharp
var builder = DistributedApplication.CreateBuilder(args);

var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true"); // ...
```

- **`AddKurrentDB("eventstore", 32113)`** roda o KurrentDB num
  [contêiner](https://www.docker.com/resources/what-container/) e o torna acessível na porta 32113 da sua máquina. O método
  vem de um pacote da comunidade, `CommunityToolkit.Aspire.Hosting.KurrentDB`. Ele também liga as projeções de sistema que
  preenchem os [streams `$et-`](/pt-BR/concepts/streams), sem os quais os dois workers não teriam o que ler.
- **`ContainerLifetime.Persistent`** mantém o contêiner rodando quando o AppHost para. Enquanto ele roda, os seus pedidos
  ainda estão lá no próximo início, que também é mais rápido.
- **`EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP`** liga o AtomPub, um jeito mais antigo de ler streams por HTTP. O commit que
  acrescentou a linha diz que a página web do KurrentDB precisa dele para o navegador de streams. O nome ainda começa com
  `EVENTSTORE`, porque o KurrentDB antes se chamava EventStoreDB. O KurrentDB aceita o prefixo antigo.

Depois vêm os quatro programas, cada um nas mesmas três linhas:

```csharp
builder.AddDotnetProject("credit-check", "../LoanApplication.EventSourcing.CreditCheck")
    .WithReference(eventstore)
    .WaitFor(eventstore);
```

**`WithReference`** passa o endereço do KurrentDB ao programa, numa variável de ambiente chamada
`ConnectionStrings__eventstore`. O .NET a lê como a connection string `eventstore`, o nome que todo `Program.cs` pede.
Nenhum programa tem um endereço escrito nas próprias configurações.

**`WaitFor`** segura o programa até o KurrentDB responder ao health check. Um contêiner que iniciou ainda não é um banco de
dados pronto. O Automated Applicants pararia com um erro se chegasse cedo demais. Os outros três registrariam erros no log
e tentariam de novo até o banco de dados responder.

```mermaid
flowchart TB
  Host["AppHost"]
  DB[("eventstore<br/>contêiner do KurrentDB")]
  AA["automated-applicants"]
  CC["credit-check"]
  DE["decision-engine"]
  UW["underwriting-webapp"]
  Host -->|"inicia primeiro"| DB
  DB -->|"saudável"| AA
  DB -->|"saudável"| CC
  DB -->|"saudável"| DE
  DB -->|"saudável"| UW
```

::: details O que a ordem não promete
Os quatro programas esperam pelo KurrentDB, e não uns pelos outros. Todos iniciam mais ou menos no mesmo momento. Num banco
de dados vazio, o Automated Applicants pode gravar o primeiro pedido antes de o Credit Check criar o seu grupo de
assinatura.

Isso não faz mal, porque um grupo novo começa no primeiro evento do seu stream.
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) explica essa configuração. Então os solicitantes não
precisam de um `.WaitFor(creditCheck)`. O código dos workers faz com que a ordem não importe.
:::

::: details Persistente, mas não um volume
Os eventos ficam dentro do contêiner. Parar o AppHost os mantém, porque o contêiner continua rodando. Eles se perdem
quando o contêiner é removido, e também quando o Aspire o troca por um novo. O Aspire faz isso em dois casos:

- As configurações do contêiner no AppHost mudaram.
- O contêiner não está rodando no próximo início, por exemplo porque você reiniciou o computador ou o Docker. O mesmo
  acontece quando você para e inicia o `eventstore` no painel.

O pacote tem um método, `WithDataVolume`, que guardaria os arquivos fora do contêiner. O exemplo não o chama, o que também
torna fácil [começar do zero](/pt-BR/operations/reset).
:::

## Os service defaults {#the-service-defaults}

[`LoanApplication.EventSourcing.ServiceDefaults`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.ServiceDefaults/Extensions.cs) é uma pequena biblioteca que os quatro programas
referenciam. Ela é parecida com o modelo que o Aspire cria para projetos novos. Cada `Program.cs` chama o método principal
dela, `AddServiceDefaults()`, que acrescenta quatro coisas:

| O quê | O que faz | Usado no exemplo? |
|---|---|---|
| [OpenTelemetry](https://opentelemetry.io/) | Coleta logs, métricas e traces e os envia | Sim, o painel do Aspire os mostra |
| Health checks | Uma verificação chamada `self` que sempre responde "saudável" | Sim, por trás de `/health` e `/alive` |
| Service discovery | Deixa um programa chamar outro pelo nome | Nenhum programa chama outro |
| Resiliência para `HttpClient` | Tempo limite e novas tentativas nas chamadas HTTP de saída | Não há chamadas desse tipo |

As duas últimas não atrapalham e esperam pelo dia em que alguém precise delas, por exemplo para
[chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks). A conexão com o KurrentDB não passa por essas
configurações.

A telemetria só é enviada quando alguém está escutando:

```csharp
var useOtlpExporter = !string.IsNullOrWhiteSpace(
    builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]);

if (useOtlpExporter)
{
    builder.Services.AddOpenTelemetry().UseOtlpExporter();
}
```

O AppHost define essa variável para cada programa e a aponta para o seu painel. Se você inicia um programa sozinho, a
variável não existe, e o programa só escreve logs no console. [Observabilidade](/pt-BR/concepts/observability) explica para
que servem os três tipos de telemetria.

## Dois endereços de saúde {#two-health-addresses}

O segundo método, `MapDefaultEndpoints()`, acrescenta dois endereços aos programas que têm um servidor web. São a aplicação
web e os dois workers.

| Endereço | Onde | Saudável quando |
|---|---|---|
| `/health` | Em todos os ambientes | O programa responde **e** o KurrentDB pode ser lido |
| `/alive` | Só em Development | O programa responde |

A verificação do KurrentDB vem do pacote que fornece o cliente, não dos service defaults. Ela lê um evento do log global.

`/health` diz menos do que o nome sugere. Um worker que estaciona todos os eventos ainda responde **Healthy**, e a aplicação
web também, enquanto lê o histórico. A resposta quer dizer "estou rodando e alcanço o banco de dados". Não quer dizer "os eventos estão
sendo tratados". [O que vigiar em produção](/pt-BR/beyond/monitoring) acrescenta verificações que dizem isso.

Neste AppHost, nada consulta esses endereços. O painel mostra um programa como rodando porque o processo dele está rodando.
Eles importam num servidor.

## Duas pastas fora da solução {#two-folders-outside-the-solution}

Ao lado dos projetos há mais duas pastas:

- [`src/CommunityToolkit.Aspire.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.EventStore), um pacote de cliente
- [`src/CommunityToolkit.Aspire.Hosting.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.Hosting.EventStore), a parte para o
  AppHost

Nada as usa. Elas não estão no arquivo de solução, e nenhum projeto se refere a elas. São cópias iniciais do suporte da
comunidade do Aspire ao EventStoreDB, o nome antigo do KurrentDB, escritas para o .NET 8 e o EventStoreDB 24.10. O exemplo
precisou delas por alguns dias em novembro de 2024, até o mesmo código ser publicado como pacotes NuGet. Desde outubro de
2025, ele usa as versões desses pacotes para o KurrentDB.

Você pode ignorar as duas pastas. Se você buscar `AddEventStore` no código e cair ali, está no lugar errado. Os métodos em uso
são `AddKurrentDB`, no AppHost, e `AddKurrentDBClient`, nos programas.

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**A porta 32113 está ocupada.** O AppHost não consegue oferecer o KurrentDB ali, e os quatro programas ficam esperando. Pare o
programa que está com a porta ou mude o número no AppHost. As configurações dos quatro programas não o contêm.

**O AppHost é parado.** Os quatro programas param com ele. O contêiner continua rodando, e o KurrentDB ainda responde em
`localhost:32113`. Você pode ler os eventos ali enquanto todo o resto está parado.

**Um programa cai.** O painel mostra que ele falhou. O AppHost não o inicia de novo sozinho. Você pode fazer isso com um
clique no painel.

<div class="deeper">

**Para ir mais fundo:** [Rode com o Aspire](/pt-BR/run/aspire) inicia tudo isso na sua máquina.
[Configuração](/pt-BR/reference/configuration) lista cada configuração que o AppHost passa adiante.

</div>
