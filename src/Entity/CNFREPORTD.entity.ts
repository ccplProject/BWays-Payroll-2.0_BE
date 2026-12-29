import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('CNFREPORTD')
export class CNFREPORTD {
    @PrimaryColumn({ type: 'int' })
    REPORT_CODE: number;

    @PrimaryColumn({ type: 'int' })
    CODE: number;

    @Column({ type: 'int', default: 1 })
    AC_TYPE: number;

    @PrimaryColumn({ type: 'int' })
    AC_CODE: number;

    @Column({ type: 'int', nullable: true, default: 0 })
    AC_CATG: number;

    @Column({ type: 'int', nullable: true, default: 0 })
    REF_CODE: number;

    @Column({ type: 'int', nullable: true })
    BKCH_GLACNO: number;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSADD_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSADD_LOGIN: string;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSCHNG_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSCHNG_LOGIN: string;

    @Column({ type: 'int', default: 0 })
    STATUS_CODE: number;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYS_DATE: string;

    @Column({ type: 'nvarchar', length: 100, nullable: true })
    USER_NAME: string;
}

