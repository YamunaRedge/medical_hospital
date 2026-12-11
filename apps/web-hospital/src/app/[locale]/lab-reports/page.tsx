import { LabReports } from "@/components/client/account";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";

export const revalidate = 60;

/** Signed-in tool: the sign-in code proves the mobile; the API only returns this family's records. */
const r = infoRoute({
  key: "hospital.lab-reports",
  path: "/lab-reports",
  group: "dailyUse",
  extra: async () => {
    return (
      <Band>
        <Panel>
          <IntlScope ns={["signin","reports"]}>
            <LabReports />
          </IntlScope>
        </Panel>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
