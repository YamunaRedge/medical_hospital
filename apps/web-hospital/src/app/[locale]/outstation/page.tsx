import { CallbackForm } from "@/components/client/forms";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.outstation",
  path: "/outstation",
  group: "patientInfo",
  extra: () => (
    <Band tone="soft">
      <Panel>
        <IntlScope ns={["forms"]}>
          <CallbackForm kind="outstation" />
        </IntlScope>
      </Panel>
    </Band>
  ),
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
