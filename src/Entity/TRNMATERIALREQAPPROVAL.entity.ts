import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('TRNMATERIALREQAPPROVAL')
export class TRNMATERIALREQAPPROVAL {
    @PrimaryColumn({ type: 'bigint' })
    REQ_NO: string;

    @PrimaryColumn({ type: 'int' })
    SR_NO: number;

    @Column({ type: 'int' })
    APPROVAL_LEVEL: number;

    @Column({ type: 'int', nullable: true })
    EMP_NO: number;

    @Column({ type: 'int' })
    STATUS_CODE: number;

    @Column({ type: 'nvarchar', length: 200, nullable: true })
    REMARK: string;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSADD_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSADD_LOGIN: string;
}

