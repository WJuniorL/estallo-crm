"use client";
import { EditContactDialog } from "@/components/contacts/EditContactDialog";
import { useCamposPersonalizados } from "@/hooks/campos/useCamposPersonalizados";
import { useContact } from "@/hooks/contacts/useContact";

/**
 * O mesmo "Editar contato" da ficha, para telas que só têm o id do contato
 * (o painel do Inbox). Busca o contato só quando o diálogo abre.
 */
export function EditarContatoPorId({
  contactId,
  open,
  onOpenChange,
}: {
  contactId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const contato = useContact(open ? contactId : "");
  const campos = useCamposPersonalizados("contact", open);
  const contact = contato.data?.data;
  if (!contact) return null;
  return (
    <EditContactDialog
      contact={contact}
      open={open}
      onOpenChange={onOpenChange}
      customFieldDefs={(campos.data?.definicoes ?? [])
        .filter((d) => !d.hidden)
        .map((d) => ({ key: d.key, label: d.label, type: d.type, options: d.options }))}
    />
  );
}
