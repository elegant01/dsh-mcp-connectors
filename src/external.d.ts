// DSH 宿主在运行时提供给客户端 ModuleLoader 的 UI primitives，不在本仓库依赖里。
declare module "@deepseek-ai/dsh-client-ui-primitives/client" {
  export const Button: import("react").ComponentType<{
    variant?: "ghost" | "outline" | "primary" | "danger" | string;
    size?: "sm" | "md" | "lg" | string;
    icon?: import("react").ReactNode;
    className?: string;
    disabled?: boolean;
    onClick?: () => void;
    children?: import("react").ReactNode;
  }>;
}
