# Dados pessoais num log de eventos

::: tip Em resumo
O exemplo guarda o nome, o endereço e o documento de identidade de uma pessoa num evento feito para ficar para sempre.
Muitas leis dão às pessoas o direito de ter os seus dados apagados. Esses dois desejos se chocam. Esta página lista onde os dados
vão parar hoje, mostra três saídas e explica por que apagar um stream no KurrentDB não é o fim do trabalho. Ela não é
aconselhamento jurídico.
:::

## A página que você não pode arrancar {#the-page-you-may-not-tear-out}

O banco prometeu a si mesmo que ninguém nunca tira uma folha de uma pasta. Aí chega uma carta: "Vocês negaram o meu
empréstimo há dois anos. Por favor, apaguem tudo o que têm sobre mim." O pedido pode ser justo. Agora a regra que tornava
as pastas tão confiáveis está no caminho.

Um banco cuidadoso pensa nisso **antes** de escrever a primeira pasta. Ele guarda a folha pessoal numa gaveta separada e
escreve só um número na pasta. Quando a carta chega, ele esvazia a gaveta. A pasta ainda diz que o pedido 4711 foi negado
com um score 3, mas ninguém mais consegue saber de quem era.

## Onde os dados estão hoje {#where-the-data-is-today}

Todas as pessoas do exemplo são inventadas. Com pessoas de verdade, a lista seria esta:

| Onde | O quê |
|---|---|
| `LoanRequested` | Nome completo, documento de identidade, rua, cidade, estado, valor |
| `CreditChecked` | O documento de identidade mais uma vez, e o score |
| `LoanApproved`, `LoanDenied` | O nome do analista e o motivo, que é texto livre |
| Memória da aplicação web | Nome, documento de identidade, cidade, estado, score, motivo, nome do analista |
| Cada navegador aberto | O mesmo, de **todos** os pedidos |
| Logs | Normalmente só ids e scores, mas uma mensagem de erro pode ter mais |
| Mensagens de erro em [eventos estacionados](/pt-BR/operations/parked-events) | Normalmente nada, mas depende do erro |

É fácil esquecer os logs numa lista dessas. O Automated Applicants escreve só o id de um pedido:

```csharp
_logger.LogInformation("Appending event {EventId} to stream.", eventToAppend.Id);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs)

Passar o evento inteiro seria tão curto quanto isso, e poria o nome, o endereço e o documento de identidade no log. O
evento é um [record](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record), e o .NET escreve
um record como texto com todos os campos. Uma linha dessas é copiada para onde quer que os logs vão, e logs costumam ser
lidos por muito mais gente do que o banco de dados.

A cópia em `CreditChecked` também não tem utilidade. Nem o Decision Engine nem a aplicação web leem `NationalId` desse
evento. Um campo que ninguém lê é o mais barato de deixar de fora.

## O que a lei pede, em linhas gerais {#what-the-law-asks-for-roughly}

Na UE, o [artigo 17 do GDPR](https://gdpr-info.eu/art-17-gdpr/) dá às pessoas o direito ao apagamento em vários casos. A
LGPD no Brasil e leis de outros países têm regras parecidas. O direito tem limites. Um banco muitas vezes **precisa**
guardar registros das suas decisões de crédito por anos, e então pode recusar. Mas esse dever acaba um dia, e raramente
cobre todos os campos.

Então a pergunta de verdade é "por quanto tempo precisamos disto, e o que acontece depois?". Só o banco e os advogados
dele podem respondê-la. O software precisa ser capaz de cumprir a resposta.

## Três saídas {#three-ways-out}

### Mantenha-os fora dos eventos {#keep-it-out-of-the-events}

Guarde os dados pessoais numa tabela comum, e ponha só a chave dela no evento:

```csharp
public sealed record LoanRequested(Guid Id, Guid CustomerId, decimal LoanAmount,
    DateTimeOffset Timestamp) : IEvent;
```

Isto é um exemplo, não é código do repositório. Para apagar uma pessoa, apague uma linha. É a saída mais simples de
entender e costuma ser a melhor.

Ela tem um preço. Os eventos sozinhos já não contam a história inteira, e a página precisa das duas fontes. Há também um
segundo banco para fazer backup. E se o cliente se muda, o pedido antigo mostra o endereço novo, a menos que você guarde o
endereço como era na época.

### Criptografe e jogue a chave fora {#encrypt-it-and-throw-away-the-key}

Com **crypto-shredding**, os campos pessoais são criptografados antes de serem guardados, com uma chave separada para cada
pessoa. As chaves ficam em outro lugar. Para apagar uma pessoa, apague a chave dela. Os eventos ficam onde estão, e a parte
criptografada vira ruído, também em todos os backups.

Os eventos continuam completos, e é por isso que quem usa event sourcing gosta dessa saída. Em troca, você precisa manter
um cofre de chaves que nunca pode perder uma chave por acidente e que precisa mesmo esquecer uma de propósito. Os backups
antigos do **cofre de chaves** também precisam expirar. E se apagar uma chave conta como apagar os dados é uma pergunta em
que [as pessoas discordam](https://verraes.net/2019/05/eventsourcing-patterns-throw-away-the-key/). Pergunte antes de
construir em cima disso.

### Apague o stream {#delete-the-stream}

Aqui cada pedido tem um stream só dele, então apagar esse stream remove um pedido e não toca em mais nada. É uma vantagem
dos streams pequenos. Se o banco pode esquecer o pedido inteiro, esta é uma opção de verdade.

Mas apagar no KurrentDB leva mais de um passo.

## O que apagar um stream faz de verdade {#what-deleting-a-stream-really-does}

1. **Apague o stream.** Ler esse stream agora diz que ele não existe. Os dados ainda estão no disco.
2. **Rode um scavenge.** É a limpeza do KurrentDB, que reescreve os arquivos sem os eventos apagados. Ela não roda sozinha
   se você não configurar isso, e num cluster precisa rodar em cada servidor.
3. **Pense nos backups.** Os antigos ainda têm tudo até expirarem.

Entre os passos 1 e 2, algo surpreendente acontece neste exemplo. A aplicação web não lê streams individuais. Ela lê o log
de **todos** os eventos, chamado `$all`, e o filtra pelo nome `loanRequest-`. Segundo a documentação do KurrentDB, eventos
apagados continuam visíveis em `$all` até um scavenge removê-los. Então, depois de um reinício, a aplicação web ainda
listaria o pedido apagado.

E depois do scavenge, uma aplicação web que não foi reiniciada ainda o tem na memória, porque nada disse a ela para
esquecer.

::: details Mais fundo: os links que ficam para trás
Os streams `$et-LoanRequested` e `$et-CreditChecked`, que os workers leem, contêm links para os eventos originais. Quando o
original é apagado, o link fica e não aponta para nada. Ele não guarda dados pessoais, só o nome do stream e um número.

Se um link desses chega a um worker, por exemplo porque um evento antigo é entregue de novo, não há evento para ler. O
`Deserialize` lança uma exceção, e o worker estaciona o link como qualquer outro evento que ele não consegue ler. A linha
de log então traz o nome do link, por exemplo `Failed to handle event 5 in '$et-LoanRequested'; parking it.` Você pode
deixá-lo estacionado. Um replay só o estacionaria de novo.

O KurrentDB também pode encurtar um stream em vez de apagá-lo. A configuração `$tb` (truncate before) esconde todos os
eventos antes de um número, e `$maxAge` esconde eventos depois de um tempo. Eventos do meio de um stream não podem ser
removidos. Para este exemplo isso não ajuda muito, já que os dados pessoais estão nos dois primeiros eventos e tudo depois
deles se apoia neles. Há também uma
[ferramenta de redação](https://docs.kurrent.io/server/v26.1/operations/redaction.html) licenciada que apaga o conteúdo de
eventos individuais. O KurrentDB a chama de último recurso.
:::

## As outras cópias {#the-other-copies}

Seja qual for a sua escolha, apagar precisa alcançar tudo o que foi copiado: a lista da aplicação web, abas do navegador,
logs, traces, exportações, e-mails e qualquer sistema para o qual você
[enviou mensagens](/pt-BR/beyond/message-brokers).

Um jeito limpo de fazer isso é mais um evento. `CustomerErased` diz a cada leitor para esquecer essa pessoa. A aplicação
web o trataria como qualquer outro evento e removeria o nome da sua lista. Ele contém só o id.

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. Remover `NationalId` de `CreditChecked`. Nada o lê.
2. Enviar o documento de identidade ao navegador só quando alguém abre um pedido, e só para quem pode vê-lo. Isso precisa
   antes do [login](/pt-BR/beyond/security).
3. Mover nome, endereço e documento de identidade para uma tabela própria, com a data em que cada linha pode sair.

## Saiba mais {#learn-more}

- KurrentDB, [Deleting streams and events](https://docs.kurrent.io/server/v26.1/features/streams.html)
- KurrentDB, [Scavenging](https://docs.kurrent.io/server/v26.1/operations/scavenge.html)
- Mathias Verraes, [Crypto-shredding](https://verraes.net/2019/05/eventsourcing-patterns-throw-away-the-key/)
- NCafe, [Dados pessoais num log de eventos](https://fredimachado.github.io/NCafe/pt-BR/beyond/personal-data), com mais
  sobre as leis da UE, do Brasil e da Austrália
